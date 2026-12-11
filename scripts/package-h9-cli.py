#!/usr/bin/env python3
"""Package the standalone TD-H9 USB screenshot and Bluetooth RAM CLI."""
from argparse import ArgumentParser
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
FILES = (
    "scripts/h9.mjs",
    "firmware-research/screenshot/capture.py",
    "firmware-research/module-loader/serial_clone_test.py",
    "firmware-research/kiss-tnc/host/requirements.txt",
    "prototypes/ram-probe/ble-link.py",
    "prototypes/ram-probe/h9-ram.mjs",
    "prototypes/ram-probe/heap.mjs",
    "dist/boot-logo/radio.mjs",
    "dist/boot-logo/resource.mjs",
    "dist/protocol.mjs",
)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    output = parser.parse_args().output
    with ZipFile(output, "w", ZIP_DEFLATED) as archive:
        archive.write(ROOT / "firmware-research/screenshot/README.md", "H9-CLI/README.md")
        for name in FILES:
            archive.write(ROOT / name, "H9-CLI/" + name)


if __name__ == "__main__":
    main()
