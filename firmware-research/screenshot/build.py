#!/usr/bin/env python3
"""Build an offline screenshot bench variant of the verified RC15 Full no-modem pair."""
from argparse import ArgumentParser
from hashlib import sha256
import importlib.util
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

from screen_patch import apply

HERE = Path(__file__).resolve().parent
RESEARCH = HERE.parent
RELEASE = RESEARCH / "module-loader/releases/0.1.10-rc.15"
NAME = "h9-toolbox-v0.1.10-rc.15-screen"

sys.path.insert(0, str(RESEARCH / "h9-firmware-research"))
from firmware import app_layout, decode_app_area, parse_firmware_bytes, rebuild

spec = importlib.util.spec_from_file_location("module_loader", RESEARCH / "module-loader/build.py")
loader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(loader)


def digest(data):
    return sha256(data).hexdigest()


def checked(path, expected):
    data = path.read_bytes()
    if digest(data) != expected:
        raise ValueError(f"Unexpected RC15 input {path.name}")
    return data


def app_bytes(package):
    image = parse_firmware_bytes(package).image
    decoded = decode_app_area(image)
    _, app, _ = app_layout(decoded)
    return decoded[app.data_offset:app.data_offset + app.size]


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--toolchain", type=Path, required=True)
    parser.add_argument("--stock-package", type=Path, required=True, help="official TD-H9 V1.0.38 .fw")
    parser.add_argument("--output", type=Path, required=True, help="new output directory")
    args = parser.parse_args()
    base = checked(RELEASE / "h9-toolbox-firmware-v0.1.10-rc.15-no-modem.fw",
                   "c07e2d71d8983203eccbe8efe46693a9809dec4d57ac663d36574c6f3da3172a")
    far = checked(RELEASE / "h9-toolbox-v0.1.10-rc.15-no-modem-far.bin",
                  "a989cdcee7cb02d936d63a9da0ef709f0cffda3348ea1feaabf7cd55de6c43ce")
    app = app_bytes(base)
    stock = args.stock_package.read_bytes()
    if rebuild(stock, bytes(app)) != base:
        raise ValueError("Pinned RC15 main image is not an exact application-only repack of stock")
    with TemporaryDirectory(prefix="h9-screenshot-") as temporary:
        result = apply(app, loader, args.toolchain.resolve(), Path(temporary), 0x01E852AC, 0x01E87DF8, direct=True)
    package = rebuild(stock, bytes(app))
    if app_bytes(package) != app:
        raise ValueError("Repacked application did not round-trip")
    args.output.mkdir(parents=True)
    files = {NAME + ".fw": package, NAME + "-far.bin": far}
    for filename, data in files.items():
        (args.output / filename).write_bytes(data)
    manifest = {filename: digest(data) for filename, data in files.items()}
    (args.output / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"Screenshot service: {result['bytes']} bytes of code. {json.dumps(manifest)}")


if __name__ == "__main__":
    main()
