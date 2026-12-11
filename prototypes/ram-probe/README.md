# TD-H9 RAM probe

The research `s2-ram` image supports a live 192 KiB RAM capture over
Bluetooth programming. The terminal tool uses the same reader as the
[browser probe](index.html). Standard H9 Toolbox firmware and the RC13
cleanup bench build lack the RAM cursor command. The working radio must
run the research image to capture RAM this way.

## Capture and report from a terminal

On the computer with Bluetooth access to the radio, install Node.js and
Python with Bleak. The packet bridge lists the project's Bleak dependency.
Open a terminal at the repository root.

```sh
python3 -m pip install -r firmware-research/kiss-tnc/host/requirements.txt
node prototypes/ram-probe/h9-ram.mjs scan
node prototypes/ram-probe/h9-ram.mjs dump --device DEVICE_ID --output TD-H9-ram-idle.bin
node prototypes/ram-probe/h9-ram.mjs report TD-H9-ram-idle.bin
```

On Windows, use `py -3 -m pip` to install the package if needed, then
pass `--python PATH` with the Python executable that has Bleak installed.
Use that option on other platforms if Bleak is in a virtual environment.

Power on the radio normally with the research image and enable Bluetooth
programming. Close other programs using the radio. Copy the `device` value
from the scan output. Keep the radio and Bluetooth connection active until
capture finishes. A previous hardware run took about 33 seconds per dump.
The CLI refuses to replace an existing file.

Use `report` on one or more completed captures. It prints the used block
count, total free bytes, and the largest contiguous free run in the stock
heap bitmap. The largest run describes physical blocks. An allocator can
impose stricter limits on a single allocation. If the bitmap and counters
disagree, take another capture. A live dump spans multiple reads. Keep raw
dumps private and share the small JSON report when comparing heap behavior.
[Hardware observations](../../firmware-research/resource-flash-log.md#2026-11-09-ram-probe-on-hardware-vm-banks-boot-info-idle-heap)
· [Heap layout](../../firmware-research/h9-firmware-research/evidence/stock/main-heap-bitmap.md)

## Build the matching research image

Use the pinned USB-C v1.0.38 inputs. The setup command obtains and verifies
the input image. Follow the firmware recovery guidance before replacing
the main firmware on a dedicated test radio.

```sh
python3 -I firmware-research/setup/fetch_stock.py
python3 -I firmware-research/resource-service/build.py --stage s2-ram \
  --stock-image firmware-research/setup/stock/app.bin \
  --stock-package firmware-research/setup/stock/TD-H9-V1.0.38.fw
```

The output is under `firmware-research/resource-service/build/`.
[Research service](../../firmware-research/resource-service/README.md)
· [Firmware recovery](../../wiki/guide/Backup-and-Recovery.md)

## Which connection to use

| Task | Connection |
| --- | --- |
| Read settings on the running Toolbox or stock radio | Normal power-on and USB serial with USB KISS off. Use the serial clone test with `--read-only`. |
| Export private live RAM | Normal power-on on `s2-ram` and Bluetooth. Use the CLI above or the browser probe. |
| Back up flash or recover firmware | Use the corresponding USB update mode and flasher. |
| Measure RC13 across a KISS connection or app transition | Use a future RC13-specific heap monitor to record counts while the workload runs. The legacy capture changes Bluetooth timing and observes the research firmware's stock heap. |

For a wired settings check, replace COM4 with the actual port. Install
`pyserial` in the Python environment that runs this command.

```sh
python3 -I firmware-research/module-loader/serial_clone_test.py COM4 --read-only
```

[Serial clone test](../../firmware-research/module-loader/serial_clone_test.py)
· [BR23 USB flasher](../../firmware-research/h9-flasher/README.md)
