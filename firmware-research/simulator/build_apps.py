"""Build browser adapters from local, freestanding App Manager sources."""

from pathlib import Path
from build_ui import compile_ui, ml, root, sim
import tempfile, re, shutil, json, hashlib

version = (ml / "VERSION").read_text().strip()
catalog = ml / "releases" / version / "apps"
items = json.loads((catalog / "catalog.json").read_text())["apps"]
targets = [
    "snake",
    "mines",
    "reversi",
    "pool",
    "blast_grid",
    "fuse_maze",
    "relay_tanks",
    "shaft_runner",
    "stack_shift",
]
out = sim / "catalog"
out.mkdir(exist_ok=True)
for path in catalog.iterdir():
    if path.suffix in (".h9mod", ".md") or path.name == "catalog.json":
        shutil.copyfile(path, out / path.name)
manifest = {}
pins = [
    root / "board.c",
    root / "build_apps.py",
    root / "build_ui.py",
    ml / "VERSION",
    catalog / "catalog.json",
    out / "catalog.json",
]
with tempfile.TemporaryDirectory() as folder:
    for item in items:
        name = item["id"]
        if name not in targets:
            continue
        source = ml / f"modules/{name}/{name}.c"
        text = source.read_text()
        # Replace the tick register with the virtual clock. No other MMIO.
        text = re.sub(r"#define (\w*TICK) .*0x1[dD]8[bB]0.*", r"#define \1 tick", text)
        if re.search(r"\*\).*0x[0-9a-fA-F]{5}", text):
            raise ValueError(name)
        unit = Path(folder) / (name + ".c")
        unit.write_text(
            '#include "board.c"\n'
            + text
            + "\nEXPORT(run) unsigned run(void){return module_main(0,1);}\n"
        )
        compile_ui("catalog/" + name, [unit], [])
        manifest[name] = item["sha256"]
        pins.extend([source, out / (name + ".wasm")])
(out / "runners.json").write_text(json.dumps(manifest, indent=2) + "\n")

pins.append(out / "runners.json")
pins = {
    str(p.relative_to(ml.parents[1])): hashlib.sha256(p.read_bytes()).hexdigest()
    for p in sorted(pins)
}
(root / "apps-inputs.json").write_text(json.dumps(pins, indent=2) + "\n")
(out / "version.json").write_text(json.dumps(version) + "\n")
