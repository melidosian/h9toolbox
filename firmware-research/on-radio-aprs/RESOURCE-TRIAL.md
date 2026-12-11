# APRS modem update from a Mac

This v0.1.11 test build adds a keypad updater that reads the modem payload
from the App Manager slot. It keeps the v0.1.11 features, including USB
screenshots. It runs the update on the H9 over its internal UART. The Mac
is only used to install the test build and upload three removable files.

## Install and stage

1. Install the v0.1.11 modem test build from its browser installer using
   desktop Chrome and **PTT + 2**. Start the radio normally after verification.
2. In App Manager, connect to the radio. Choose **Add from file…** and select
   `modem-a.h9mod`, `modem-b.h9mod`, and `modem-c.h9mod` together. Choose
   **Write to radio** and wait for verification. The files hold the modem
   image in the existing app slot alongside your installed apps.
3. Disconnect USB and turn the H9 off. Hold **PTT + 7** while turning it on.
   At **APRS Update**, release the keys and press **Menu** once to check
   the files. At **APRS STAGE READY**, **Menu** writes the update and
   **Back** cancels. Wait for **APRS BOOT VERIFIED**. After normal power-on,
   check **APRS Info** for **V1.0.15X**.
4. After verifying the version, remove the three `.MODEM` entries in App
   Manager and use **Write to radio**. This frees their app storage. The
   main firmware can stay installed and the modem retains its update.

On the first hardware test, use **Back** at **APRS STAGE READY** and check
normal boot before entering the screen again to write. If the bench updater
reports a missing acknowledgment or APRS Info stays on **Querying…** after
restart, follow the [Windows modem recovery instructions](../kiss-tnc/README.md#aprs-modem).

## Build and verify

From the checkout, use the pinned Type-C v1.0.38 stock package and the
normal [JieLi toolchain](../toolchain/) setup.

```sh
python3 firmware-research/on-radio-aprs/build_resource_trial.py \
  --stock-package /path/to/TD-H9-V1.0.38.fw \
  --output firmware-research/on-radio-aprs/build/mac-modem
```

The builder emits a paired main and far image, three single-module files,
and their manifest. For a narrower preset, pass
`--variant=-no-33cm`, `--variant=-no-quick`, or
`--variant=-no-quick-no-33cm`. Use a different output directory for each
preset.

Host tests reconstruct the pinned modem image from a normal App Manager
bundle and verify each UART write in a simulated transfer. Hardware checks
are pending for early reads of the external flash, the keypad flow, and
modem boot after programming.
