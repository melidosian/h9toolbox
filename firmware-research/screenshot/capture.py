#!/usr/bin/env python3
"""Capture a live TD-H9 screenshot over USB serial."""
from argparse import ArgumentParser
from pathlib import Path
from struct import pack, unpack_from
import sys
from zlib import compress, crc32

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "module-loader"))
from serial_clone_test import BLOCK, Radio

WIDTH, HEIGHT = 160, 128
PIXELS = WIDTH * HEIGHT
FRAME_BYTES = PIXELS // 2
START, NEXT, STATUS = 0x3F60, 0x3F80, 0x3FA0


class SerialPort:
    def __init__(self, port):
        self.port = port

    def write(self, data):
        self.port.write(data)
        self.port.flush()

    def read(self, size, timeout):
        self.port.timeout = timeout
        return self.port.read(size)


def status(radio, address):
    reply = radio.read_block(address)
    if reply[:4] != b"H9SS":
        raise RuntimeError("This radio did not advertise screenshot support. Install H9 Toolbox v0.1.11 or a later release with screenshot support.")
    if reply[4:8] != bytes((1, WIDTH, HEIGHT, 1)):
        raise RuntimeError("Unsupported screenshot protocol, dimensions or pixel format.")
    generation, covered, cursor = unpack_from("<IHH", reply, 8)
    if covered != PIXELS:
        raise RuntimeError(f"The radio has drawn {covered:,}/{PIXELS:,} pixels. Open a full-screen menu or return to the channel screen and retry.")
    return generation, cursor


def capture(radio, progress=lambda _: None):
    try:
        radio.enter()
        for attempt in range(3):
            generation, cursor = status(radio, START)
            if cursor != 0:
                raise RuntimeError("The radio did not reset its screenshot cursor.")
            pixels = b"".join(radio.read_block(NEXT) for _ in range(FRAME_BYTES // BLOCK))
            end_generation, cursor = status(radio, STATUS)
            if end_generation == generation and cursor == FRAME_BYTES:
                return pixels
            if attempt < 2:
                progress("The radio did not return a stable frame. Retrying…")
        raise RuntimeError("The radio did not return a stable frame. Try a still screen.")
    finally:
        radio.exit()


def png(pixels):
    if len(pixels) != FRAME_BYTES:
        raise ValueError("Incomplete screen data.")
    palette = bytes(6) + bytes(
        intensity if hue & bit else 0
        for intensity in (128, 255) for hue in range(1, 8) for bit in (4, 2, 1)
    )
    stride = WIDTH // 2
    rows = b"".join(b"\x00" + pixels[i:i + stride] for i in range(0, FRAME_BYTES, stride))

    def chunk(kind, data):
        return pack(">I", len(data)) + kind + data + pack(">I", crc32(kind + data))

    return b"\x89PNG\r\n\x1a\n" + b"".join((
        chunk(b"IHDR", pack(">IIBBBBB", WIDTH, HEIGHT, 4, 3, 0, 0, 0)),
        chunk(b"PLTE", palette),
        chunk(b"IDAT", compress(rows)),
        chunk(b"IEND", b""),
    ))


def main():
    parser = ArgumentParser(description=__doc__)
    subcommands = parser.add_subparsers(dest="command", required=True)
    subcommands.add_parser("ports", help="list serial ports")
    screenshot = subcommands.add_parser("screenshot", help="save the radio screen as a PNG")
    screenshot.add_argument("--port", required=True, help="radio's USB serial port")
    screenshot.add_argument("--output", required=True, type=Path, help="new PNG file")
    args = parser.parse_args()
    try:
        import serial
        from serial.tools import list_ports
    except ImportError:
        print("Install the USB dependency with python3 -m pip install pyserial.", file=sys.stderr)
        return 1

    try:
        if args.command == "ports":
            for port in sorted(list_ports.comports()):
                print(f"{port.device}\t{port.description}")
            return 0
        if args.output.exists():
            raise FileExistsError(f"Output already exists: {args.output}")
        with serial.Serial(args.port, 115200, timeout=0.05, write_timeout=2) as port:
            pixels = capture(Radio(SerialPort(port)), lambda message: print(message, file=sys.stderr))
        with args.output.open("xb") as output:
            output.write(png(pixels))
        print(f"Saved {WIDTH}×{HEIGHT} screenshot to {args.output}.")
    except KeyboardInterrupt:
        return 130
    except (OSError, RuntimeError) as error:
        print(f"Screenshot: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
