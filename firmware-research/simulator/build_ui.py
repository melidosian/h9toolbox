"""Compile the same menu and LCD renderer as the .41 speech bench."""

from pathlib import Path
import os, subprocess, tempfile, re, json, hashlib

root = Path(__file__).resolve().parent
ml = root.parent / "module-loader"
sim = ml.parents[1] / "dist/simulator"
zig = os.environ.get("ZIG", ml / "build/speech/zigtools/ziglang/zig")
opt = os.environ.get("WASM_OPT", "wasm-opt")


def compile_ui(name, sources, flags):
    with tempfile.TemporaryDirectory() as tmp:
        wasm = Path(tmp) / "raw.wasm"
        subprocess.run(
            [
                zig,
                "cc",
                "-target",
                "wasm32-freestanding",
                "-Oz",
                "-fno-builtin",
                "-nostdlib",
                "-Wl,--no-entry",
                "-Wl,--export-memory",
                "-Imodules/common",
                "-Imodules/menu",
                "-Imenu-replacement",
                "-I" + str(root),
                *flags,
                *sources,
                "modules/common/gfx.c",
                "-o",
                wasm,
            ],
            cwd=ml,
            check=True,
        )
        subprocess.run(
            [
                opt,
                wasm,
                "--enable-bulk-memory",
                "--enable-sign-ext",
                "--asyncify",
                "--pass-arg=asyncify-imports@env.wait_ticks",
                "-Oz",
                "-o",
                sim / (name + ".wasm"),
            ],
            check=True,
        )


if __name__ == "__main__":
    subprocess.run(
        ["node", "menu-replacement/generate_settings.mjs"], cwd=ml, check=True
    )
    # Share all CTCSS/DCS values, retaining existing quick-select indices.
    codes = {
        int(n): s.replace(" Hz", "")
        for n, s in re.findall(
            r'\{(\d+), "([^"]+)"', (ml / "menu-replacement/radio_tones.h").read_text()
        )
    }
    order = [65535, 1648, 2181, 4096, 4656, 5139, 32803, 49187, 33061]
    order.extend(i for i in codes if i not in order)
    (sim / "tones.mjs").write_text(
        "export const toneCodes="
        + json.dumps(order)
        + ";\nexport const tones="
        + json.dumps([codes[i] for i in order])
        + ";\n"
    )
    compile_ui(
        "menu",
        [
            root / "menu.c",
            *[
                "menu-replacement/radio_" + n + ".c"
                for n in ["settings", "actions_catalog", "channels", "editor", "aprs"]
            ],
        ],
        ["-DH9_RADIO_SETTINGS", "-DH9_RESIDENT_TX", "-DH9_BASE_41", "-DH9_SPEECH"],
    )
    subprocess.run(["node", root / "speech.mjs"], check=True)
    subprocess.run([
        zig, "cc", "-target", "wasm32-freestanding", "-Oz", "-fno-builtin",
        "-nostdlib", "-Wl,--no-entry", "-Wl,--export-memory", "-Imodules/common",
        *["-Wl,--export="+x for x in ["image","input","mount","begin","chunk"]],
        "speech/preview.c", "modules/common/speech.c", "modules/common/flash_pages.c",
        "-o", sim / "speech.wasm",
    ], cwd=ml, check=True)
    # Source and output pins are checked by node --test test/simulator*.test.mjs.
    include = [
        root / "board.c",
        root / "menu.c",
        root / "build_ui.py",
        ml / "modules/menu/toolbox_menu.c",
        ml / "modules/common/gfx.c",
        ml / "modules/common/font.h",
        ml / "modules/common/key_ramp.h",
        ml / "modules/common/app_theme.h",
        ml / "modules/common/h9mod.h",
        ml / "modules/common/speech.c",
        ml / "modules/common/speech.h",
        ml / "modules/common/flash_pages.c",
        ml / "modules/common/flash_pages.h",
        ml / "speech/preview.c",
        ml / "speech/phonics.py",
        ml / "speech/install.mjs",
        root / "speech.mjs",
        sim / "speech.wasm",
        sim / "voice.h9say",
        sim / "voice.dir",
        sim / "menu.wasm",
        sim / "tones.mjs",
        sim.parent / "settings.mjs",
    ]
    for pattern in [
        "radio_*.h",
        "radio_settings.c",
        "radio_actions_catalog.c",
        "radio_channels.c",
        "radio_editor.c",
        "radio_channel_editor.c",
        "radio_aprs.c",
        "radio_speech.c",
        "generate_settings.mjs",
    ]:
        include.extend((ml / "menu-replacement").glob(pattern))
    pins = {
        str(p.relative_to(ml.parents[1])): hashlib.sha256(p.read_bytes()).hexdigest()
        for p in sorted(include)
    }
    (root / "menu-inputs.json").write_text(json.dumps(pins, indent=2) + "\n")
