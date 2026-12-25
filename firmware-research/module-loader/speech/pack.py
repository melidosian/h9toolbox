"""Build a read-only H9 speech pack from licensed clips. No radio access."""
import argparse
import binascii
import json
import re
import struct
import wave
from pathlib import Path

PAGE = 256
MAX_BYTES = 0xCC0000 - 0xA20000
RATE = 11025


def pack(clips, pronunciations=None, detail=2):
    """Map tokens to PCM16 or a sequence of up to eight recorded units."""
    if detail not in (1, 2):
        raise ValueError("Choose terse (1) or full (2)")
    words = dict(pronunciations or {})
    if words.keys() & clips.keys():
        raise ValueError("Ambiguous pronunciation")
    names = sorted([*clips, *words])
    if not 1 <= len(names) <= 4096:
        raise ValueError("Invalid vocabulary size")
    for key in names:
        if not re.fullmatch(r"[A-Z0-9@+./%&-]{1,31}", key):
            raise ValueError(f"Invalid token {key!r}")
    first = 1 + (len(names)+3)//4
    pages = [bytearray(PAGE) for _ in range(first)]
    struct.pack_into("<8sHHHH", pages[0], 0, b"H9SAY001", RATE, len(names), first, detail)
    units = {}
    for key, pcm in sorted(clips.items()):
        if not pcm or len(pcm) % 2 or len(pcm) > 2 * RATE * 10:
            raise ValueError(f"Invalid clip size for {key}")
        units[key] = (len(pages), (len(pcm)+PAGE-1)//PAGE)
        if (len(pages)+units[key][1]) * 260 > MAX_BYTES:
            raise ValueError("Voice data would exceed the contiguous resource slot")
        pages.extend(pcm[i:i+PAGE].ljust(PAGE, b'\0') for i in range(0, len(pcm), PAGE))
    for i, key in enumerate(names):
        entry = pages[1+i//4]
        at = (i%4)*64
        struct.pack_into("<32s", entry, at, key.encode("ascii"))
        seq = words.get(key, [key])
        if not isinstance(seq, list) or not 1 <= len(seq) <= 8 or any(k not in units for k in seq):
            raise ValueError(f"Invalid pronunciation for {key}")
        for j, unit in enumerate(seq):
            struct.pack_into("<HH", entry, at+32+4*j, *units[unit])
    return b''.join(struct.pack("<HH", i, binascii.crc_hqx(page, 0))+page for i, page in enumerate(pages))


def wav(path):
    with wave.open(str(path), 'rb') as w:
        if (w.getframerate(), w.getsampwidth(), w.getnchannels()) != (RATE, 2, 1):
            raise ValueError(f"Expected mono PCM16 at {RATE} Hz in {path}")
        pcm = w.readframes(w.getnframes())
        if len(pcm) != 2*w.getnframes():
            raise ValueError(f"Truncated WAV {path}")
        return pcm


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('manifest', type=Path)
    p.add_argument('output', type=Path)
    a = p.parse_args()
    doc = json.loads(a.manifest.read_text())
    data = pack({k: wav(a.manifest.parent/v) for k,v in doc['clips'].items()},
                doc.get('pronunciations'), doc.get('detail',2))
    a.output.write_bytes(data)
    print(f"{len(data)} bytes, {len(data)//260} pages")


if __name__ == '__main__':
    main()
