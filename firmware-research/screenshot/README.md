# H9 CLI

Install **H9 Toolbox v0.1.11** or later using the normal installer. All
v0.1.11 presets include USB screenshots. [Firmware installer](https://h9toolbox.com/firmware-update/)

Run these commands from the repository or the extracted CLI bundle. Use
Node.js 20+ and Python 3.10+. The screenshot command needs PySerial.

```sh
python3 -m pip install pyserial
node scripts/h9.mjs ports
node scripts/h9.mjs screenshot --port /dev/cu.usbmodem101 --output h9.png
```

Power on the radio normally, plug it in with a USB-C data cable and choose
the port shown by `ports`. Windows ports look like `COM5`. Use
`--python PATH` if PySerial lives in a virtual environment. Close other
programs using the port. Set **Menu → Radio Tools → USB KISS** to off if
enabled.

Open the screen you want to capture and leave it still while the CLI reads
it. The resulting PNG is 160×128. It uses a 15-color palette. If the radio
has yet to draw the full screen, open a full-screen menu or return to the
channel screen. The CLI retries a changing frame and preserves any
existing file at the output path.

The display mirror follows LCD writes from the main firmware and Toolbox
graphics helpers. Physical-radio validation is pending. The first test
should compare the channel screen, the Toolbox menu, and an installed app
with the PNGs.

## RAM probe

The restored `scan`, `dump`, and `report` commands use the legacy RAM probe.
Live dumps need Bluetooth, Python with Bleak, and the separate `s2-ram`
research firmware. `report` also works offline with previously saved
captures. [RAM probe setup](https://github.com/melidosian/h9toolbox/tree/dev/firmware-research/resource-service)

```sh
node scripts/h9.mjs scan
node scripts/h9.mjs dump --device DEVICE_ID --output h9-ram.bin
node scripts/h9.mjs report h9-ram.bin
```
