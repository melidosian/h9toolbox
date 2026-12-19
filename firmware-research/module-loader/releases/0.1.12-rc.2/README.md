# H9 Toolbox Firmware v0.1.12-rc.2

Install the firmware and update APRS to 1.1.3 in App Manager. Update About
to 1.8 for this release's feature list. No modem update is required.

With Smart selected, saving APRS TX channel now also saves the live transmit
frequency and side. To repair a stale route, check the desired frequency,
then save the existing TX channel again. Beacon Status shows the current
APRS TX selection even while waiting for GPS. A changed route displays
a warning until the saved target matches. Confirm the frequency before
saving Smart again. B locked still waits for B to be the selected side.

## Rebuild

Follow the [unified loader commands](../0.1.10-rc.11/README.md#rebuild-the-firmware-pairs)
with release 0.1.12-rc.2. For each variant, pass its loader output directory
to the resource updater builder instead of using the combined RC15 stage.

From firmware-research, for the Full pair run

    python3 on-radio-aprs/build_resource_trial.py --version 0.1.12-rc.2 \
      --stock-package setup/stock/TD-H9-V1.0.38.fw \
      --base-dir module-loader/build/full --output on-radio-aprs/build/full

Use separate directories and the matching --variant suffix for other builds.
Name the main and far files according to [builds.json](builds.json).
Pass the Full output's aprs_modem_setup.h9mod to publish_catalog.py
with --modem-setup and use the matching Full module bundle with --smartbeacon.
Verify the release with sha256sum -c SHA256SUMS.

The route change has been tested in simulation. Physical validation is pending.
