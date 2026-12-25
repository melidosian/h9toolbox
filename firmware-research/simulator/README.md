# TD-H9 browser simulator

Serve dist over HTTPS or localhost. Open /simulator/ for manual control or
/simulator/?demo=tour for the guided sequence. Edit dist/simulator/demos.mjs
to update the guided sequence. Visitors can take over by pressing any radio key.

Speaker audio starts on load or on the first interaction allowed by the browser.
Mute silences playback across resets and demos. Microphone access requires
selecting Use microphone and granting browser permission.

On iPhone, open the simulator in Safari and tap Test receive with the microphone
off. Standby is silent. Confirm playback again after selecting Use microphone
and Release mic, denying permission, or returning from another tab. The simulator
requests the playback session where supported. The system still chooses the
output route. Test with Bluetooth disconnected to check the built-in speakers.
The RX sample loads independently from the optional speech resources.

## Keeping the radio and simulator together

The 0.2.0 simulator runs the production C menu, settings engine, channel editor,
key repeat logic and RGB565 renderer compiled to WebAssembly. The board adapter
uses in-memory settings and simulated peripherals. Keep menu changes in the
shared C implementation. Update the simulator adapters and tests alongside any
new firmware behavior. The source manifests and CI check flag stale builds.
They do not prove equivalence of modeled hardware.

With Zig 0.13, Binaryen 121, Python 3 and Node 24, run from the repo root.
Set ZIG and WASM_OPT to the respective executable paths when needed. The local
Zig default is the one used by the speech demo.

```sh
python3 firmware-research/simulator/build_ui.py
python3 firmware-research/simulator/build_apps.py
node --test test/simulator*.test.mjs
```

The menu builder compiles the same C speech engine, creates a simulated NOR
directory for voice.h9say and checks the pack. Run the simulator with
`#speech` to try arbitrary English text locally. The test input bypasses the
radio's message transport. See module-loader/speech/README.md for the memory
constraints. The model notice travels with the pack in LICENSE.speech.txt.

The menu builder also generates tones.mjs from the radio's tone table.
The apps builder follows module-loader/VERSION and copies only released
App Manager packages, metadata and notices. The site uses the same catalog
validation, SHA-256, CRC, bundle layout and size limits as App Manager.
Only selected app IDs are saved to local storage. Verified packages are
reloaded on startup. The nine supported app loops use their corresponding
C sources. Spectrum and About have modeled views. Other entries install
without execution. Hidden modem setup is excluded from the app list.
The site never executes downloaded machine code as a browser app.

The Pi32 interpreter runs selected scan, tuning and TX permission routines
from recognized user-selected .38 and .41 firmware files locally. The
0.2.0 menu is built from source, independent of the file supplied. Legacy
profiles use simplified menus. The home screen, Quick Change, speech routing,
radio settings bridge and RF behavior remain models. There is no native boot,
real Bluetooth, RF or radio programming. Stock hardware actions are unavailable.

For a standalone deployment, copy dist/simulator to the document root with
dist/apps/{bundle,catalog}.mjs, dist/boot-logo/resource.mjs and
dist/firmware-update/firmware.mjs under their corresponding subdirectories.
Adjust ../apps and ../firmware-update imports at that root to ./apps and
./firmware-update. Do not package private .41 firmware, recordings, backups
or settings. The faceplate is original CSS based on TIDRADIO photos. See
catalog/LICENSE.dkxce.md for the app attribution. The Pi32 instruction
metadata is from the project's CC0 table. The voice pack and recorded sample
are existing H9 Toolbox speech assets.

## Accessible radio controls

The same radio buttons handle touch, pointer, keyboard and assistive clicks.
Activate the LCD to repeat a menu selection or hear the two home-screen
channels. Open Controls for single-activation long presses and the keyboard
shortcut preference. Radio announcements remain available to screen readers
when simulator audio is muted. The old reader query parameter has no effect.

The WebAssembly adapter reports the actual selected row, channel, item
count and edit state to the browser. It uses the firmware's filtered prompt
values. Keep private text fields out of announcements. Display announcements
are independent of voice guidance and simulator mute. Automatic scans and
the demo avoid announcing each LCD frame. Graphical app playfields are
visual only.

### Manual VoiceOver check on iPhone

1. Open the simulator in Safari. Find Radio controls via the Headings
   rotor. Swipe to Read radio display and double-tap. Check both A and B.
2. Activate Up and Down quickly. Verify the last channel and frequency
   match the display and that focus stays on the activated button.
3. From home, activate Menu four times, then Up and Back. Check the edit
   announcement and cancellation. Repeat with Menu to save.
4. Return home. Activate Menu, Up, Menu to open Accessibility. Confirm
   changes still speak with Voice guidance off and simulator audio muted.
5. Open Controls and try Hold Back from home. Test simulated PTT with
   the sample. Verify the second tap stops it and it times out independently.
6. Add and remove an app, dismiss the dialog and check focus returns to
   App Manager. Pause and resume the guided demo, then take over.
