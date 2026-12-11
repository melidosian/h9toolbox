# H9 CLI

Run these commands from the repository or the extracted bench bundle. Use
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
enabled. For the first bench run, keep Bluetooth off to leave RAM available.

Open the screen you want to capture and leave it still while the CLI reads
it. The resulting PNG is 160×128. It uses a 15-color palette. If the radio
has yet to draw the full screen, open a full-screen menu or return to the
channel screen. The CLI retries a changing frame and preserves any
existing file at the output path.

## Screenshot bench firmware

The screenshot command requires the matching **v0.1.10-rc.15 screenshot**
main and far payloads in the bundle's `firmware/` directory. The standard
installer's RC15 binaries lack the capture service. The bench build uses
RC15 Full with the modem updater excluded and reserves about 10 KiB of
main-chip RAM for the display mirror. The first physical-radio check is
pending.

Use a test Type-C TD-H9. Save the codeplug and a complete firmware recovery
point before installing the pair. The project USB flasher writes both
payloads in one session. On a powered-off radio connected by USB-C, hold
**8** while switching it on to enter **BR23 UBOOT1.00**. Verify the device
with the flasher's `probe` command and use the official Type-C v1.0.38
package as the stock reference. See [USB flasher setup](https://github.com/melidosian/h9toolbox/tree/dev/firmware-research/h9-flasher)
for device selection and platform permissions.

```sh
python3 firmware-research/h9-flasher/h9_flasher.py flash \
  firmware/h9-toolbox-v0.1.10-rc.15-screen.fw \
  --far firmware/h9-toolbox-v0.1.10-rc.15-screen-far.bin \
  --stock-base /path/to/TD-H9-V1.0.38.fw --device DEVICE \
  --backup before-screen-main.bin --far-backup before-screen-far.bin --yes
```

Power-cycle for normal operation only after both payloads verify. Keep the
backups private. With a complete `.h9hid` recovery point, use
**PTT + 2** at power-on for recovery. [Backup and recovery guide](https://h9toolbox.com/firmware-update/recovery/)

Start by capturing the channel screen and the Toolbox menu. Compare
orientation, text, and colors with the LCD. Then capture an installed app.
The display mirror follows LCD writes from the main firmware and Toolbox
graphics helpers. Screens that use a different drawing path need a bench
check before they can be relied on for screenshots.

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

## Rebuild from source

Use a project checkout with the JieLi toolchain and pinned stock package.
The builder verifies its published RC15 inputs and regenerates the pair.

```sh
python3 firmware-research/screenshot/build.py \
  --toolchain /path/to/jieli-linux-toolchains-20260730.1 \
  --stock-package /path/to/TD-H9-V1.0.38.fw --output firmware
```
