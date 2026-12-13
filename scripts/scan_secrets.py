#!/usr/bin/env python3
"""Scan tracked files without printing matched values."""
import hashlib
import os
import re
import subprocess
import sys
from pathlib import Path


PATTERNS = {
    "aws-access-key-id": r"(AKIA|ASIA)[0-9A-Z]{16}",
    "private-key-block": r"-----BEGIN ([A-Z]+ )?PRIVATE KEY-----",
    "json-web-token": r"eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}",
    "github-token": r"(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})",
    "azure-client-secret": r"[A-Za-z0-9~._-]{3}[0-9]Q~[A-Za-z0-9~._-]{30,}",
    "static-web-apps-token": r"[0-9a-f]{60,}-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-[0-9]+",
    "presigned-signature": r"X-Amz-Signature=[0-9a-f]{64}",
    "aws-secret-assignment": r"aws_secret_access_key\s*[=:]\s*[A-Za-z0-9/+]{30,}",
    "quoted-secret-assignment": r"""(password|passwd|secret|api[_-]?key|client[_-]?secret|access[_-]?token)[A-Za-z0-9_]*["']?\s*[:=]\s*["'][A-Za-z0-9/+_=.~-]{20,}["']""",
}

# Each exception binds an exact synthetic match to its source path and rule.
FIXTURES = {
    # Literal dummy Boto3 signing key in an offline upload test.
    ("backend/tests/test_upload.py", "quoted-secret-assignment", "1f8b6621a8355443e8c3ff830d79e08724b193b5e50a20b44714e93d949c133a"),
}


def main() -> int:
    root = Path(os.fsdecode(subprocess.check_output(["git", "rev-parse", "--show-toplevel"]).rstrip(b"\r\n")))
    files = sys.argv[1:] or [
        os.fsdecode(name)
        for name in subprocess.check_output(["git", "ls-files", "-z"], cwd=root).split(b"\0")
        if name
    ]
    patterns = {rule: re.compile(pattern, re.IGNORECASE if "assignment" in rule else 0) for rule, pattern in PATTERNS.items()}
    findings = set()
    for name in files:
        path = root / name
        if path.is_symlink() or not path.is_file():
            continue
        text = path.read_bytes().decode("utf-8", errors="replace")
        filename = path.relative_to(root).as_posix()
        for rule, pattern in patterns.items():
            for match in pattern.finditer(text):
                digest = hashlib.sha256(match[0].encode()).hexdigest()
                if (filename, rule, digest) not in FIXTURES:
                    findings.add((filename, rule))
    for filename, rule in sorted(findings):
        print(f"POSSIBLE SECRET [{rule}] in {filename}")
    if findings:
        print("Secret scan failed. Review the named files privately.")
        return 1
    print(f"Secret scan passed for {len(files)} files.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
