# H9 Toolbox 0.2.0 speech bench

This is an offline engineering experiment for the TD-H9 V1.0.41 port.
No radio or firmware is needed to try the listening test. The firmware uses
a private .41 application inside an older .38 container. Boot, recovery,
radio timing and audio routing are unverified. Do not distribute or install it.

## Listening test

Open the built H9-speech.html in a browser with WebAssembly and Web Audio.
Use Tab to move between buttons and Space to play a sample. Escape stops
playback. Try a name that is in the vocabulary (Cross Mountain), then one
that is absent (Trailhead). The second should use English pronunciation rules. Everything stays on the device.
The browser uses the production C decoder with a simulated clock. It assembles
the audio before playback, so it cannot measure hardware latency or dropouts.

## Controls in the bench firmware

- From the root of Menu, press Up then Menu to open **Accessibility**.
  The first item toggles Voice guidance. Choose Full or Terse in Verbosity.
  Channel speech and Menu speech have independent switches. Prompt volume
  scales the prompt samples to radio level, half, quarter or one eighth.
  High contrast uses a white accent on black in the unified menu.
  Text size reuses Compact, Large and Extra large from Display & buttons.
- In **Radio Settings → Display & buttons**, choose a short or long press
  for Top, PF1 or PF2 and select **Speak status**.
  Firmware never assigns a key on its own. The simulator
  demonstration starts with an example assignment on Top short.
  Immediate PTT2 or OD PTT assignments may consume the press first.
- From the idle home screen, the assigned button requests the active side,
  memory number and name or VFO, frequency, estimated battery percentage,
  configured power and dual watch when readable, and the APRS enable flag.
  This is a snapshot. It does not measure RF output or confirm beacon delivery.
  The keypad # button is unchanged. Busy and queued presses can be dropped.
- In the unified menu, tap star while browsing for a temporary override. The supplied pack cycles Full, Terse, Off. Terse shortens named
  memories. The next key interrupts a prompt. The channel editor reads
  the selected memory, field, changed value and save or cancel notice.
  Unified menu text fields including DTMF are suppressed. Channel names
  are intentionally audible. Leaving the menu stops menu speech.
- The home action works independently of menu speech. It yields to scan,
  active RX, TX, PTT, monitoring, VOX, the satellite tracker and unavailable
  runtime or resources. No spoken scan state during scanning, Quick Change speech, live APRS inbox reading
  or Bluetooth routing yet. Home channel speech observes side, channel and
  VFO frequency changes at display ticks. The initial snapshot is silent.
  Busy events may be discarded. Bench tests cannot verify radio timing.

## Layout

The six new controls share one byte in tagged VM record 244. Unrecognized
lengths and tags reject writes. Independently verify key availability on
hardware before use. Text size remains in VM 246. At 0x29970 an eight-byte
cache holds flags and the previous home tune state, after label state and
below the first display row. Boot clears the cache.

The loader clears the pending gesture and owner bytes at 0x29901 and 0x29902
on startup. The CRC gate lives at 0x29900 and label state begins at 0x29904.
The home loop runs after the far-image check, reads up to four chunks per
pass and exits on the next non-release event. The PF handler only posts the
gesture. It does no audio, NOR or settings work. Menu and Quick Change take
down any home session before using their own state.

The 1,808-byte Pi32 session lives in the existing 0x2A400–0x2AFFF module
scratch window. It includes a 1,068-byte four-page cache, two 64-sample
blocks, a bounded text request and setting scratch. No speech heap allocation.
Compiler stack frames and stock driver buffers are separate. This is a
read-only cache for cold data. It cannot expand the stack or hold writable
objects across app changes.

The pack shares the game allocation. It cannot coexist with another game
pack in that allocation. The directory at 0xA1F000 commits a single segment
in [0xA20000, 0xCC0000). Playback never erases or writes the chip. The
bench installer uses the existing resource service and refuses a different
directory, conflicting sectors or damaged input. The service checks the
full upload. Runtime checks directory CRC, completion marker, page identity,
page CRC and clip bounds. CRC detects errors and does not authenticate content.

## English speech

Use the shipped `dist/simulator/voice.h9say` with the 0.2.0 bench. It contains
658 keys including spoken words, digits and aliases. For example, the prompt
volume control plays two recorded words. The simulator compiles the firmware's
C decoder to WebAssembly. There is no second JavaScript pronunciation table.

Unknown words with a vowel (including Y) use CMU English letter-to-sound
rules. A decision tests up to three neighboring letters on either side of a
letter and returns silence or a sequence of recorded speech sounds. The
reader streams these from flash. Boundary pauses keep words separate.
Numbers, letters next to digits in callsigns and consonant-only initialisms
retain individual characters. English spelling is irregular. Names, accents,
abbreviations and words from other languages can sound wrong. Text is
limited to 159 bytes, with unsupported characters treated as spaces.

The simulator's **Test speech** field is a local listening tool for sample
text. The on-radio APRS message app occupies the same RAM slot as the speech
session. Calling voice code directly from that app would overwrite live
module state. The message example tests the decoder without making that call.

Each record starts with a little-endian 16-bit index and CRC16/XMODEM over
the following 256 bytes. The header holds H9SAY002, sample rate, token count,
first audio page and preferred detail as little-endian 16-bit fields after
the magic. The 26 decision roots start at byte 16 of the payload. Sorted
64-byte entries each hold a 32-byte NUL-padded token and up to eight pairs
of first page and page count. The next 797 pages store 25,504 eight-byte
decision records. The first two audio pages supply a pause. Each audio page
stores seven independent 36-byte IMA-style differential blocks of 64 samples
at 11025 Hz. A block starts with a signed predictor, step index and padding,
then 63 low-nibble-first codes. Version 1 resources retain PCM and spelling.
The new pack needs the new decoder. The bench installer will refuse to
overwrite an existing pack or any other game allocation.

The production pack is the playback asset. To author another v2 pack, run
`python3 -m speech.phonics manifest.json cmulex-folder output.h9say`.
Supply **clips** and **pronunciations** as below, plus a **sounds** mapping
from lowercase CMU phone names including stress suffixes to recorded mono
WAV files. Use the three digest-pinned textual cmu_lts files from
[Flite cmulex](https://github.com/festvox/flite/tree/master/lang/cmulex).
See `dist/simulator/LICENSE.speech.txt` for the model license and modifications.
The original recording sessions are separate from the repository. To rebuild
the simulator from the pack, follow `../../simulator/README.md` in firmware-research.

## Reproduce offline

From firmware-research/module-loader, use Python 3, Node 24 and a Linux C
compiler with AddressSanitizer and UBSan. The regression fixture is silent.
The sample pack is provided separately. Keep captures and builds out of Git.

```sh
python3 -m unittest speech.test_pack
mkdir -p build/speech
node speech/simulate.mjs /path/to/voice.h9say build/speech/chip.bin
sh speech/host.sh
build/speech/bench build/speech/chip.bin build/speech/status.raw
ffmpeg -f s16le -ar 11025 -ac 1 -i build/speech/status.raw build/speech/status.wav
node speech/demo.mjs /path/to/voice.h9say build/speech/demo.html build/speech/status.raw
```

The last command requires Zig 0.13 on PATH or ZIG pointing at its executable.
It compares the browser PCM to the native status and menu example before
writing the standalone file. The bench expects the sample's full-first
vocabulary. Its optional final argument can be a custom phrase.

To build a legacy version 1 pack from authorized WAV files, run
`python3 speech/pack.py manifest.json voice.h9say`. The manifest maps tokens
to relative paths, with optional aliases and sequences of recorded units.
A minimal example follows.

```json
{"clips":{"MOUNTAIN":"mountain.wav","POINT":"point.wav"},
 "pronunciations":{"MTN":["MOUNTAIN"],".":["POINT"]},"detail":2}
```

For the browser build follow [the simulator instructions](../../simulator/README.md).
The offline 0.2.0 firmware packaging tools and test images are separate
from this simulator update. The installer keeps its existing release.

## Hardware gates

First verify .41 boot and USB recovery independently. On an instrumented
bench with RF contained, check all six presses, press and release timing,
the stock scanner, satellite tracking, PTT, VOX, remote TX, scheduled
beacons and a carrier appearing during every phase of playback. Monitor RF
audio for prompt leakage, including buffered DAC audio after cancellation.
Verify amplifier restoration, stock prompt and receive audio, watchdog,
SPI contention, time between home ticks, stack high-water marks, battery
display, all three manual codes, missing pack and interrupted reads.
Do not enable for operators until those checks pass.
