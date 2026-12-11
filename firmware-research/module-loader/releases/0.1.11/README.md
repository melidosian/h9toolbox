# H9 Toolbox Firmware v0.1.11

Install with the regular H9 Toolbox firmware updater. Every preset supports
USB screenshots through the [H9 CLI](../../../screenshot/README.md). With
the radio powered on normally, connect it over USB-C and run
`node scripts/h9.mjs screenshot --port PORT --output h9.png`.

Update **About** through App Manager to see v0.1.11 and the installed
firmware options.

Install v0.1.11 directly. For an older modem that needs the KISS packet
fix, use **APRS modem setup for KISS** and update the modem separately
with **PTT + 7** over USB on Windows. A modem already running **V1.0.15X**
has the packet fix. [Modem instructions](../../../kiss-tnc/README.md#aprs-modem)

Follow the [rebuild instructions](../0.1.10-rc.11/README.md#rebuild-the-firmware-pairs)
with `release=0.1.11`, skipping `combine_rc4.py`. Use the four loader
build pairs, padding each far payload with `0xFF` to `0x12000` bytes.
Verify the pairs and catalog with `sha256sum -c SHA256SUMS`. Physical-radio
validation of screenshot capture on v0.1.11 is pending.
