# H9 Toolbox Firmware v0.1.12-rc.1

Install with the normal H9 Toolbox updater. After restart, select
**Continue in App Manager**. The **Set up the APRS modem** panel explains
how to stage the update, use **PTT + 7** to apply it, and remove the files
afterward. If APRS Info already shows **V1.0.15X**, skip modem setup.

All four firmware pairs retain USB screenshots and the existing
Quick Change and experimental 33 cm options. The APRS image takes app
storage while it is staged. The main firmware carries the keypad updater.
[Hardware and bench details](../../../on-radio-aprs/RESOURCE-TRIAL.md)

## Rebuild

Use the pinned Type-C v1.0.38 stock package and JieLi compiler. Build
each pair with `on-radio-aprs/build_resource_trial.py --version 0.1.12-rc.1`
from its pinned v0.1.11 base. For each nondefault combination, pass
`--variant=-no-33cm`, `--variant=-no-quick`, or
`--variant=-no-quick-no-33cm`. Rename the resulting main and far files
using the matching IDs in [builds.json](builds.json).

Rebuild the Full App Manager catalog using the standard
[unified loader commands](../0.1.10-rc.11/README.md#rebuild-the-firmware-pairs)
with `release=0.1.12-rc.1`. The combined RC15 staging command is unnecessary.
Pass `--modem-setup /path/to/aprs_modem_setup.h9mod` to
`publish_catalog.py` using the grouped file emitted with the Full pair.
Check the result with `sha256sum -c SHA256SUMS`.

The App Manager flow and simulated UART transfer are verified. The
resource-backed keypad update awaits its first physical TD-H9 test.
