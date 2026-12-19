#!/usr/bin/env python3
"""Build firmware that reads the APRS update from the App Manager slot."""
from argparse import ArgumentParser
import importlib.util
import json
import subprocess
import sys
from pathlib import Path

from build import (APP_BASE, IMAGE_SIZE, KISS, ROOT, app_bytes, checked_bytes,
                   compile_stage, digest, parse_firmware_bytes, patch_app, patch_modem, rebuild)
from combine_rc4 import FAR_START, RESIDENT_START, STOCK_SHA, STUB_END, STUB_START

RELEASE = ROOT.parent / "module-loader/releases/0.1.11"
BASE_VERSION = 0x0000010B
HEAP_END = 0x27000
STAGE = 0xF8C10
PART_BYTES = 7168
NAME = "h9-toolbox-v0.1.11-modem-setup-bench"


def build(stock_package, output, variant="", version="0.1.11", base_dir=None):
    spec = importlib.util.spec_from_file_location("module_build", ROOT.parent / "module-loader/build.py")
    module_build = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module_build)
    version_word = module_build.firmware_version_word(version)
    stock = checked_bytes(stock_package, STOCK_SHA)
    stage_flash = STAGE
    old_version = BASE_VERSION
    if base_dir:
        # Verify the freshly compiled main, menu, resident and app bundle as a set.
        verifier = ROOT.parent / "module-loader/menu-replacement/prepare_trial.py"
        subprocess.run([sys.executable, str(verifier), str(base_dir), "--stock-base", str(stock_package)],
                       check=True, stdout=sys.stderr)
        firmware = json.loads((base_dir / "h9_toolbox_modules-manifest.json").read_bytes())["firmware"]
        if firmware["firmware_version"] != version:
            raise ValueError("Unexpected base firmware version")
        base = checked_bytes(base_dir / "h9_toolbox_modules_OFFLINE_EXPERIMENT.fw", firmware["package_sha256"])
        flash = parse_firmware_bytes(base).image
        far = bytearray((base_dir / "unified-far-0xEA000.bin").read_bytes().ljust(0x12000, b"\xff"))
        build_id = version + variant
        stage_flash = 0xF9000
        old_version = version_word
    else:
        build_id = "0.1.11" + variant
        reference = next((row for row in json.loads((RELEASE / "builds.json").read_bytes()) if row["id"] == build_id), None)
        if reference is None or reference["includeModem"]:
            raise ValueError("Expected a standard v0.1.11 firmware pair")
        base = checked_bytes(RELEASE / f"h9-toolbox-firmware-v{build_id}.fw", reference["packageSha256"])
        flash = parse_firmware_bytes(base).image
        if digest(flash) != reference["imageSha256"]:
            raise ValueError("Base main image differs from the release")
        far = bytearray(checked_bytes(RELEASE / f"h9-toolbox-v{build_id}-far.bin", reference["farSha256"]))
    app = app_bytes(flash)
    modem = patch_modem((KISS / "APRS-1.0.15-rx15-rxff.bin").read_bytes())
    if len(modem) != IMAGE_SIZE:
        raise ValueError("Unexpected modem image size")

    output.mkdir(parents=True)
    entry = 0x01E00000 + stage_flash - 0x5000
    stage = compile_stage(output, modem, HEAP_END - 0x100, entry=entry,
                          image_offset=RESIDENT_START - stage_flash, resource_image=True)
    start, end = stage_flash - FAR_START, RESIDENT_START - FAR_START
    if len(stage) > end - start:
        raise ValueError("Modem stage overlaps the resident service")
    if far[start:end] != b"\xff" * (end - start):
        raise ValueError("The staging code would overlap the installed menu")
    far[start:start + len(stage)] = stage
    patched, stub_size, changes = patch_app(
        app, stage, output, HEAP_END, app.index(b"H9AP") + 24, version_word,
        stage_entry=entry, cave_offset=STUB_START, cave_end=STUB_END,
        cave_fill=b"\0", old_version=old_version, heap_opcode=bytes.fromhex("c5ff"),
    )
    package = rebuild(stock, patched)
    image = parse_firmware_bytes(package).image
    if app_bytes(image) != patched or image[:0x5000] != flash[:0x5000]:
        raise ValueError("The trial firmware failed verification")
    files = {NAME + ".fw": package, NAME + "-far.bin": far}

    # Each old loader can safely invoke the entry: it immediately returns.
    inert_entry = bytes.fromhex("40208000")  # r0 = 0; rts
    modules = []
    for number, at in enumerate(range(0, len(modem), PART_BYTES)):
        suffix = "ABC"[number]
        module = {"name": f".MODEM {suffix}", "body": inert_entry + modem[at:at + PART_BYTES],
                  "bss": 0, "entry": 0}
        modules.append(module)
        data = module_build.bundle([module])
        if module_build.parse_bundle(data)[0]["body"] != module["body"]:
            raise ValueError("Modem file failed bundle validation")
        files[f"modem-{suffix.lower()}.h9mod"] = data
    files["aprs_modem_setup.h9mod"] = module_build.bundle(modules)
    for name, data in files.items():
        (output / name).write_bytes(data)
    info = {"version": version, "base": build_id, "stage_flash": hex(stage_flash), "stage_bytes": len(stage),
            "stub_bytes": stub_size, "modem_sha256": digest(modem), "image_sha256": digest(image),
            "main_hook_spans": changes, "files": {name: digest(data) for name, data in files.items()}}
    (output / "manifest.json").write_text(json.dumps(info, indent=2) + "\n")
    return info


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--stock-package", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--version", default="0.1.11")
    parser.add_argument("--variant", default="", choices=("", "-no-33cm", "-no-quick", "-no-quick-no-33cm"))
    parser.add_argument("--base-dir", type=Path)
    args = parser.parse_args()
    print(json.dumps(build(args.stock_package, args.output.resolve(), args.variant, args.version, args.base_dir), indent=2))
