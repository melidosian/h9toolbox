# H9 Toolbox Firmware v0.1.11

Install with the regular H9 Toolbox firmware updater. Every preset supports
USB screenshots through the [H9 CLI](../../../screenshot/README.md). With
the radio powered on normally, connect it over USB-C and run
`node scripts/h9.mjs screenshot --port PORT --output h9.png`.

Update **About** through App Manager to see v0.1.11 and the installed
firmware options.

If **APRS Info** shows **V1.0.15X**, install v0.1.11 directly. To update
the modem, open **Advanced → Update the APRS modem** in the firmware
installer. Use **PTT + 2** to install the temporary RC15 updater, then
**PTT + 7** to apply the modem image. After confirming **V1.0.15X**, use
the current installer to replace the temporary firmware with v0.1.11.
The modem keeps its installed image.

Follow the [rebuild instructions](../0.1.10-rc.11/README.md#rebuild-the-firmware-pairs)
with `release=0.1.11`, skipping `combine_rc4.py`. Use the four loader
build pairs, padding each far payload with `0xFF` to `0x12000` bytes.
Verify the pairs and catalog with `sha256sum -c SHA256SUMS`. Physical-radio
validation of screenshot capture on v0.1.11 is pending.
