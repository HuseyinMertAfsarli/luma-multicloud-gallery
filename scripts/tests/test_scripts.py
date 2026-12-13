"""Offline tests for the CI helper scripts. Run with: python -m unittest discover -s scripts/tests -p 'test_*.py'"""

import json
import os
import shutil
import stat
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SUMMARY = ROOT / "scripts" / "tf_plan_summary.py"
CI_TF = ROOT / "scripts" / "ci-terraform.sh"
SCAN = ROOT / "scripts" / "scan-secrets.sh"
BACKEND = ROOT / "scripts" / "deploy-backend.sh"
BASH = shutil.which("bash")

# Secret-shaped strings are assembled at run time so this file never contains one literally.
FAKE_AWS_KEY = "AK" + "IA" + "ABCDEFGHIJKLMNOP"
FAKE_JWT = ".".join(["ey" + "J" + "A" * 20, "B" * 20, "C" * 20])


def plan_json(changes):
    return json.dumps({
        "resource_changes": [{"address": a, "change": {"actions": acts, "before": {"password": "hunter2-" + "secret-value"},
                                                       "after": {"token": "tok-" + "x" * 30}}} for a, acts in changes],
        "output_changes": {"leak": {"after": "output-secret-value"}},
    })


class SummaryTests(unittest.TestCase):
    def run_summary(self, text):
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as handle:
            handle.write(text)
        try:
            return subprocess.run([sys.executable, str(SUMMARY), handle.name], capture_output=True, text=True, check=True).stdout
        finally:
            os.unlink(handle.name)

    def test_only_addresses_and_actions_are_printed(self):
        out = self.run_summary(plan_json([("aws_s3_bucket.a", ["create"]), ("aws_x.b", ["update"]), ("aws_y.c", ["no-op"]), ("data.d", ["read"])]))
        self.assertIn("aws_s3_bucket.a  create", out)
        self.assertIn("aws_x.b  update", out)
        self.assertNotIn("aws_y.c", out)
        self.assertNotIn("data.d", out)
        for leaked in ("hunter2", "tok-", "output-secret-value", "password", "token"):
            self.assertNotIn(leaked, out)

    def test_replacement_is_reported_without_an_approval_hash(self):
        out = self.run_summary(plan_json([("r.a", ["delete", "create"])]))
        self.assertIn("replace 1", out)
        self.assertNotIn("sha256", out)


class CiTerraformTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        self.log = self.dir / "calls.log"
        self.fake = self.dir / "bin"
        self.fake.mkdir()
        (self.fake / "terraform").write_text(f"""#!/usr/bin/env bash
echo "$*" >> "{self.log.as_posix()}"
case "$2" in
  init) exit "${{FAKE_INIT_EXIT:-0}}";;
  plan) for a in "$@"; do case "$a" in -out=*) printf plan > "${{a#-out=}}";; esac; done
        [ "${{FAKE_PLAN_FAIL:-}}" = 1 ] && {{ echo "Error: failed with secret-looking-detail"; exit 1; }}
        exit "${{FAKE_PLAN_EXIT:-2}}";;
  show) [ "${{FAKE_SHOW_FAIL:-}}" != 1 ] && cat "{(self.dir / 'plan.json').as_posix()}";;
  apply) exit "${{FAKE_APPLY_EXIT:-0}}";;
esac
""", newline="\n")
        (self.fake / "terraform").chmod(0o755 | stat.S_IEXEC)
        (self.dir / "plan.json").write_text(plan_json([("aws_s3_bucket.a", ["create"])]))

    def tearDown(self):
        self.tmp.cleanup()

    def run_script(self, *args, **env):
        merged = {**os.environ, "PATH": f"{self.fake}{os.pathsep}{os.environ['PATH']}", "GITHUB_ACTIONS": "", **env}
        return subprocess.run([BASH, str(CI_TF), *args], capture_output=True, text=True, env=merged, cwd=ROOT)

    def calls(self):
        return self.log.read_text() if self.log.exists() else ""

    def test_plan_mode_takes_no_lock_and_never_applies(self):
        result = self.run_script("plan", "aws")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("-lock=false", self.calls())
        self.assertNotIn(" apply ", self.calls())
        self.assertIn("aws_s3_bucket.a  create", result.stdout)
        self.assertNotIn("hunter2", result.stdout + result.stderr)

    def test_apply_and_actions_environment_are_rejected_before_terraform(self):
        self.assertEqual(self.run_script("apply", "aws", "0" * 64).returncode, 2)
        self.assertEqual(self.run_script("plan", "aws", GITHUB_ACTIONS="true").returncode, 2)
        self.assertEqual(self.calls(), "")

    def test_no_change_is_success(self):
        self.assertEqual(self.run_script("plan", "aws", FAKE_PLAN_EXIT="0").returncode, 0)

    def test_plan_failures_propagate_without_printing_details_or_running_show(self):
        result = self.run_script("plan", "aws", FAKE_PLAN_FAIL="1")
        self.assertEqual(result.returncode, 1)
        self.assertNotIn("secret-looking-detail", result.stdout + result.stderr)
        self.assertNotIn(" show ", self.calls())
        self.assertEqual(self.run_script("plan", "aws", FAKE_PLAN_EXIT="9").returncode, 9)

    def test_init_and_show_failures_are_fatal(self):
        self.assertNotEqual(self.run_script("plan", "aws", FAKE_INIT_EXIT="1").returncode, 0)
        self.assertNotEqual(self.run_script("plan", "aws", FAKE_SHOW_FAIL="1").returncode, 0)


class SecretScanTests(unittest.TestCase):
    def scan(self, content, name="sample.txt"):
        with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
            path = Path(tmp) / name
            path.write_text(content)
            rel = str(path.relative_to(ROOT)).replace(os.sep, "/")
            return subprocess.run([BASH, str(SCAN), rel], capture_output=True, text=True, cwd=ROOT)

    def test_detects_and_never_prints_the_secret(self):
        for content in (f"key = {FAKE_AWS_KEY}\n", f"t = {FAKE_JWT}\n", "-----BEGIN " + "RSA PRIVATE KEY-----\n", "password = '" + "p" * 24 + "'\n"):
            result = self.scan(content)
            self.assertEqual(result.returncode, 1, content)
            self.assertIn("POSSIBLE SECRET", result.stdout)
            for leaked in (FAKE_AWS_KEY, FAKE_JWT, "p" * 24):
                self.assertNotIn(leaked, result.stdout)

    def test_public_values_pass_but_fixture_keywords_do_not_bypass_detection(self):
        self.assertEqual(self.scan("measurement id G-5FKJ9JLSWV and role arn:aws:iam::390625802072:role/x\n").returncode, 0)
        for label in ("synthetic", "placeholder", "example", "dummy"):
            with self.subTest(label=label):
                result = self.scan(f"key = {FAKE_AWS_KEY}  # {label}\n", name="package-lock.json")
                self.assertEqual(result.returncode, 1)
        assignment = "secret = '" + "synthetic-local-signing-key" + "'\n"
        self.assertEqual(self.scan(assignment).returncode, 1)


class BackendDeployTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        self.log = self.dir / "calls.log"
        bin_dir = self.dir / "bin"
        bin_dir.mkdir()
        (bin_dir / "az").write_text(f"""#!/usr/bin/env bash
echo "$*" >> "{self.log.as_posix()}"
case "$1 $2" in
  "account show") echo "${{FAKE_SUBSCRIPTION:-e424076e-5294-47f8-a472-eabe48feb069}}";;
  "functionapp deployment") exit "${{FAKE_DEPLOY_EXIT:-0}}";;
esac
""", newline="\n")
        (bin_dir / "curl").write_text("""#!/usr/bin/env bash
health="$FAKE_HEALTH"
[ -z "$health" ] && health='{"status": "ok", "ready": true}'
echo "$health"
""", newline="\n")
        for name in ("az", "curl"):
            (bin_dir / name).chmod(0o755 | stat.S_IEXEC)
        self.bin = bin_dir
        self.bash_env = self.dir / "bash-env"
        self.bash_env.write_text(
            f'az() {{ bash "{(bin_dir / "az").as_posix()}" "$@"; }}\n'
            f'curl() {{ bash "{(bin_dir / "curl").as_posix()}" "$@"; }}\n',
            newline="\n",
        )
        self.zip = self.dir / "api.zip"
        self.zip.write_bytes(b"PK")

    def tearDown(self):
        self.tmp.cleanup()

    def run_script(self, *args, **env):
        merged = {**os.environ, "PATH": f"{self.bin}{os.pathsep}{os.environ['PATH']}", "BASH_ENV": self.bash_env.as_posix(), "LUMA_HEALTH_RETRIES": "2", "LUMA_HEALTH_SLEEP": "0", "FAKE_HEALTH": "", **env}
        return subprocess.run([BASH, str(BACKEND), *args], capture_output=True, text=True, env=merged)

    def calls(self):
        return self.log.read_text() if self.log.exists() else ""

    def test_deploys_to_the_fixed_app_and_waits_for_readiness(self):
        result = self.run_script(str(self.zip))
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("--name func-luma-student-e2luma", self.calls())
        self.assertIn("--resource-group rg-luma-student-e2luma", self.calls())
        self.assertIn("--build-remote false", self.calls())

    def test_wrong_subscription_extra_arguments_and_bad_packages_deploy_nothing(self):
        self.assertNotEqual(self.run_script(str(self.zip), FAKE_SUBSCRIPTION="11111111-1111-1111-1111-111111111111").returncode, 0)
        self.assertNotEqual(self.run_script(str(self.zip), "other-app").returncode, 0)
        self.assertNotEqual(self.run_script(str(self.dir / "missing.zip")).returncode, 0)
        (self.dir / "notes.txt").write_text("x")
        self.assertNotEqual(self.run_script(str(self.dir / "notes.txt")).returncode, 0)
        self.assertNotIn("config-zip", self.calls())

    def test_failed_deploy_or_unready_backend_fails_the_script(self):
        self.assertNotEqual(self.run_script(str(self.zip), FAKE_DEPLOY_EXIT="1").returncode, 0)
        unready = self.run_script(str(self.zip), FAKE_HEALTH='{"status": "ok", "ready": false}')
        self.assertNotEqual(unready.returncode, 0)
        self.assertIn("did not report ready:true", unready.stderr)
        nested = self.run_script(str(self.zip), FAKE_HEALTH='{"status": "ok", "meta": {"ready": true}}')
        self.assertNotEqual(nested.returncode, 0)


if __name__ == "__main__":
    unittest.main()
