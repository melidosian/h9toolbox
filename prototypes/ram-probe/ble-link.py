#!/usr/bin/env python3
"""Read-only TD-H9 BLE clone transport for the RAM probe CLI."""

import argparse
import asyncio
import json
import sys
from threading import Thread

SERVICE = "0000ff00-0000-1000-8000-00805f9b34fb"
WRITE = "0000ff02-0000-1000-8000-00805f9b34fb"
NOTIFY = "0000ff01-0000-1000-8000-00805f9b34fb"

HANDSHAKE_FRAMES = {bytes.fromhex("50564f4a485c14"), b"\x02", b"\x06", b"E"}
# Keep this in step with ResourceRadio.readRam in dist/boot-logo/radio.mjs.
STATUS_ADDRESSES = range(0x4000, 0x40C0, 0x20)  # six 32 KiB RAM banks
BULK_ADDRESSES = range(0x3C00, 0x3CA0, 0x20)   # read with one of five packet sizes
CURSOR_AND_LINK = {0x3E20, 0x3E40, 0x3E60}     # restore link, fix link, select RAM
DISCONNECTED = object()


def emit(**message):
    print(json.dumps(message), flush=True)


def read_only_frame(line):
    try:
        request = json.loads(line)
        value = request["write"]
        if not isinstance(value, str) or len(value) > 14:
            raise ValueError
        frame = bytes.fromhex(value)
    except (KeyError, TypeError, ValueError):
        raise ValueError("Expected a JSON request with a hexadecimal write frame.") from None

    if frame in HANDSHAKE_FRAMES:
        return frame
    if len(frame) == 4 and frame[0] == 0x52 and frame[3] == 0x20:
        address = int.from_bytes(frame[1:3], "big")
        if address in STATUS_ADDRESSES or address in BULK_ADDRESSES or address in CURSOR_AND_LINK:
            return frame
    raise ValueError("Only TD-H9 handshake and RAM probe read requests are allowed.")


async def scan(scanner):
    devices = await scanner.discover(timeout=8, return_adv=True)
    for address, (device, advert) in sorted(devices.items()):
        name = advert.local_name or device.name or ""
        if name.upper().startswith("TD-H9") or SERVICE in (uuid.lower() for uuid in advert.service_uuids):
            emit(device=address, name=name or "TD-H9")


def read_stdin(loop, incoming):
    # A raw stream lets the daemon remain blocked on a parent's pipe during
    # disconnect without holding a buffered stdin lock at interpreter shutdown.
    try:
        with open(sys.stdin.fileno(), "rb", buffering=0, closefd=False) as source:
            for line in source:
                loop.call_soon_threadsafe(incoming.put_nowait, line)
    except RuntimeError:
        return  # The event loop already closed.
    except OSError as error:
        try:
            loop.call_soon_threadsafe(incoming.put_nowait, error)
        except RuntimeError:
            pass
        return
    try:
        loop.call_soon_threadsafe(incoming.put_nowait, None)
    except RuntimeError:
        pass


async def relay(scanner, client, device_id):
    device = await scanner.find_device_by_address(device_id, timeout=15)
    if device is None:
        raise RuntimeError(f"BLE device not found: {device_id}")

    loop = asyncio.get_running_loop()
    incoming = asyncio.Queue()
    async with client(device, disconnected_callback=lambda _: incoming.put_nowait(DISCONNECTED)) as ble:
        service = ble.services.get_service(SERVICE)
        if service is None:
            raise RuntimeError("The device has no TD-H9 FF00 programming service.")
        writer = service.get_characteristic(WRITE)
        reader = service.get_characteristic(NOTIFY)
        if writer is None or reader is None:
            raise RuntimeError("The device has no TD-H9 FF01/FF02 programming characteristics.")

        response = "write" in writer.properties
        if not response and "write-without-response" not in writer.properties:
            raise RuntimeError("The radio programming characteristic is not writable.")
        await ble.start_notify(reader, lambda _, data: emit(data=data.hex()))
        emit(ready=True)

        Thread(target=read_stdin, args=(loop, incoming), daemon=True).start()
        while (line := await incoming.get()) is not None:
            if line is DISCONNECTED:
                raise RuntimeError("Radio disconnected.")
            if isinstance(line, OSError):
                raise line
            frame = read_only_frame(line)
            await asyncio.wait_for(ble.write_gatt_char(writer, frame, response=response), timeout=10)
            emit(sent=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", metavar="scan|DEVICE_ID")
    args = parser.parse_args()
    try:
        from bleak import BleakClient, BleakScanner
    except ImportError:
        print("Install the Bluetooth dependency with python3 -m pip install bleak.", file=sys.stderr)
        return 1

    try:
        if args.target == "scan":
            asyncio.run(scan(BleakScanner))
        else:
            asyncio.run(relay(BleakScanner, BleakClient, args.target))
    except KeyboardInterrupt:
        return 130
    except asyncio.TimeoutError:
        print("BLE link: timed out writing to the radio.", file=sys.stderr)
        return 1
    except Exception as error:
        print(f"BLE link: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
