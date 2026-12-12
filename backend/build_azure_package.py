"""Package the Function App and its pinned Linux x86-64 dependencies for One Deploy."""

import argparse
import shutil
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="ZIP path, for example build/luma-api.zip")
    output = parser.parse_args().output.resolve()
    source = Path(__file__).resolve().parent

    with TemporaryDirectory(prefix="luma-azure-") as directory:
        staging = Path(directory)
        subprocess.run(
            [
                sys.executable,
                "-m",
                "pip",
                "install",
                "--disable-pip-version-check",
                "--no-compile",
                "--only-binary=:all:",
                "--platform=manylinux_2_28_x86_64",
                "--platform=manylinux2014_x86_64",
                "--implementation=cp",
                "--abi=cp312",
                "--python-version=3.12",
                "--target",
                str(staging / ".python_packages/lib/site-packages"),
                "-r",
                str(source / "requirements.txt"),
            ],
            check=True,
        )
        for name in ("host.json", "function_app.py", "requirements.txt"):
            shutil.copyfile(source / name, staging / name)
        (staging / "luma_api").mkdir()
        for path in (source / "luma_api").glob("*.py"):
            shutil.copyfile(path, staging / "luma_api" / path.name)

        output.parent.mkdir(parents=True, exist_ok=True)
        with ZipFile(output, "w") as archive:
            for path in sorted(staging.rglob("*")):
                if path.is_file():
                    entry = ZipInfo(path.relative_to(staging).as_posix())
                    entry.create_system = 3
                    entry.external_attr = 0o100644 << 16
                    archive.writestr(entry, path.read_bytes(), compress_type=ZIP_DEFLATED)


if __name__ == "__main__":
    main()
