"""Create the same Linux x86-64 Lambda ZIP from pinned wheels on Windows or Linux."""

import argparse
import hashlib
import shutil
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]


def build(destination: Path) -> str:
    with TemporaryDirectory(prefix="luma-lambda-") as directory:
        stage = Path(directory)
        subprocess.run(
            [
                sys.executable,
                "-m",
                "pip",
                "install",
                "--disable-pip-version-check",
                "--index-url",
                "https://pypi.org/simple",
                "--require-hashes",
                "--platform",
                "manylinux_2_28_x86_64",
                "--platform",
                "manylinux_2_27_x86_64",
                "--platform",
                "manylinux2014_x86_64",
                "--implementation",
                "cp",
                "--python-version",
                "3.12",
                "--abi",
                "cp312",
                "--only-binary=:all:",
                "--no-compile",
                "--target",
                str(stage),
                "-r",
                str(HERE / "requirements.txt"),
            ],
            check=True,
        )
        for package, source, names in (
            ("image_processor", HERE, ("__init__", "handler", "cleanup", "images")),
            (
                "luma_api",
                ROOT / "backend" / "luma_api",
                ("__init__", "domain", "dynamo", "dynamo_io", "repository", "errors"),
            ),
        ):
            target = stage / package
            target.mkdir()
            for name in names:
                shutil.copyfile(source / f"{name}.py", target / f"{name}.py")
        binaries = list(stage.rglob("*.so")) + list(stage.rglob("*.so.*"))
        if not any(path.name.startswith("_imaging.") for path in binaries):
            raise RuntimeError("The Pillow Linux extension is missing.")
        for library in binaries:
            with library.open("rb") as file:
                header = file.read(20)
            if header[:6] != b"\x7fELF\x02\x01" or int.from_bytes(header[18:20], "little") != 62:
                raise RuntimeError("A bundled dependency is not little-endian Linux x86-64.")
        if any(
            path.suffix.lower() in {".dll", ".pyd", ".exe", ".dylib"} for path in stage.rglob("*")
        ):
            raise RuntimeError("Unexpected non-Linux binary in the deployment package.")
        destination.parent.mkdir(parents=True, exist_ok=True)
        with ZipFile(destination, "w", compression=ZIP_DEFLATED, compresslevel=9) as archive:
            for source in sorted(
                stage.rglob("*"), key=lambda path: path.relative_to(stage).as_posix()
            ):
                relative = source.relative_to(stage)
                if (
                    not source.is_file()
                    or relative.parts[0].lower() in {"bin", "scripts"}
                    or "__pycache__" in relative.parts
                    or (source.name == "RECORD" and source.parent.name.endswith(".dist-info"))
                ):
                    continue
                entry = ZipInfo(relative.as_posix())
                entry.external_attr = 0o100644 << 16
                archive.writestr(
                    entry, source.read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9
                )
    return hashlib.sha256(destination.read_bytes()).hexdigest()


if __name__ == "__main__":
    arguments = argparse.ArgumentParser()
    arguments.add_argument("--output", type=Path, default=HERE / "build" / "image_processor.zip")
    output = arguments.parse_args().output.resolve()
    print(f"{build(output)}  {output}")
