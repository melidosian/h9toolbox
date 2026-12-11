#!/usr/bin/env python3
"""Build an offline screenshot bench variant of the verified RC15 Full no-modem pair."""
from argparse import ArgumentParser
from hashlib import sha256
import importlib.util
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
RESEARCH = HERE.parent
RELEASE = RESEARCH / "module-loader/releases/0.1.10-rc.15"
NAME = "h9-toolbox-v0.1.10-rc.15-screen"

sys.path.insert(0, str(RESEARCH / "h9-firmware-research"))
from firmware import app_layout, decode_app_area, parse_firmware_bytes, rebuild

spec = importlib.util.spec_from_file_location("module_loader", RESEARCH / "module-loader/build.py")
loader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(loader)

CODE_START, CODE_END = loader.BLE_KISS_CODE_END, loader.BLE_KISS_MODEM_SPILL_END
CPU = loader.IMAGE_BASE + CODE_START


def digest(data):
    return sha256(data).hexdigest()


def checked(path, expected):
    data = path.read_bytes()
    if digest(data) != expected:
        raise ValueError(f"Unexpected RC15 input {path.name}")
    return data


def patch(app, address, expected, new):
    offset = address - loader.IMAGE_BASE
    old = bytes.fromhex(expected)
    if len(old) != len(new) or app[offset:offset + len(old)] != old:
        raise ValueError(f"Unexpected patch bytes at {address:#x}")
    app[offset:offset + len(old)] = new


def branch(op, address, target):
    data = loader.asm.assemble_source(f"{op} {target - address - 4}\n")
    code = next(section.data for section in loader.elf.read(data).sections if section.name == ".text")
    decoder = loader.objdump.decoder_for(loader.table.load(), mcpu="r3")
    actual = decoder.decode(code, 0)
    if len(code) != 4 or actual is None or actual[3] != f"{op} {target - address - 4}":
        raise ValueError(f"Unexpected {op} encoding at {address:#x}: {None if actual is None else actual[3]}")
    return code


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
        scratch = Path(temporary)
        objects = [loader.assemble(HERE / "hooks.s", scratch)]
        clang = args.toolchain.resolve() / "pi32v2/bin/clang"
        for name in ("screen", "native"):
            obj = scratch / f"{name}.o"
            loader.run([str(clang), *loader.C_FLAGS, "-c", str(HERE / f"{name}.c"), "-o", str(obj)])
            objects.append(obj)
        prog = loader.link(objects, CPU, "screen_lcd_hook", scratch, "screen",
                           keep=("screen_clone_hook",))
        code = bytearray(loader.text_of(prog, CPU))
        for label, target in (("screen_lcd_resume", 0x01E4BEC8), ("screen_clone_resume", 0x01E87DF8)):
            site = loader.symbol(prog, label)
            offset = site - CPU
            if code[offset:offset + 4] != bytes(4):
                raise ValueError(f"Expected a branch placeholder at {site:#x}")
            code[offset:offset + 4] = branch("goto", site, target)

    if len(code) > CODE_END - CODE_START:
        raise ValueError("Screenshot service exceeds the unused modem staging window")
    if any(app[CODE_START:CODE_END]):
        raise ValueError("Screenshot service would overwrite an existing modem staging payload")
    app[CODE_START:CODE_START + len(code)] = code
    # LCD DMA entry, shared Toolbox SPI submit entry, clone reader call and heap end.
    patch(app, 0x01E4BEC4, "76042416", branch("goto", 0x01E4BEC4, loader.symbol(prog, "screen_lcd_hook")))
    patch(app, 0x01E852AC, "76042416", branch("goto", 0x01E852AC, 0x01E4BEC4))
    patch(app, 0x01E5D118, "81ea6e56", branch("call", 0x01E5D118, loader.symbol(prog, "screen_clone_hook")))
    patch(app, 0x01E5FB9E, "c5ff80980200", bytes.fromhex("c5ff00700200"))
    package = rebuild(stock, bytes(app))
    if app_bytes(package) != app:
        raise ValueError("Repacked application did not round-trip")
    args.output.mkdir(parents=True)
    files = {NAME + ".fw": package, NAME + "-far.bin": far}
    for filename, data in files.items():
        (args.output / filename).write_bytes(data)
    manifest = {filename: digest(data) for filename, data in files.items()}
    (args.output / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"Screenshot service: {len(code)} bytes of code. {json.dumps(manifest)}")


if __name__ == "__main__":
    main()
