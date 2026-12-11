from struct import pack_into, unpack_from
import unittest
from zlib import crc32, decompress

import capture as tool


class ClonePort:
    """Wire-level radio fixture enforcing the read-only screenshot protocol."""

    def __init__(self, changes=0):
        self.reply = b""
        self.state = "idle"
        self.generation = 9
        self.covered = tool.PIXELS
        self.marker = b"H9SS\x01\xa0\x80\x01"
        self.changes = changes
        self.frame = bytes((0xCA, 0x9F)) * (tool.FRAME_BYTES // 2)
        self.blocks = 0
        self.bad_checksum = False
        self.cursor = 0
        self.bad_cursor = False

    def write(self, request):
        assert not self.reply
        if self.state == "idle" and request == bytes.fromhex("50564f4a485c14"):
            self.state, self.reply = "ident", b"\x06"
        elif self.state == "ident" and request == b"\x02":
            self.state, self.reply = "ack", b"TDH9\xff\xff\xffN"
        elif self.state == "ack" and request == b"\x06":
            self.state, self.reply = "read", b"\x06"
        elif request == b"E":
            self.state = "closed"
        else:
            assert self.state == "read" and len(request) == 4
            assert request[0] == 0x52 and request[3] == 32
            address = int.from_bytes(request[1:3], "big")
            if address in (tool.START, tool.STATUS):
                if address == tool.START:
                    self.cursor = 0
                data = bytearray(32)
                data[:8] = self.marker
                pack_into("<IHH", data, 8, self.generation, self.covered,
                          self.cursor + (32 if self.bad_cursor and address == tool.STATUS else 0))
            else:
                assert address == tool.NEXT and self.cursor < tool.FRAME_BYTES
                data = self.frame[self.cursor:self.cursor + 32]
                self.cursor += 32
                self.blocks += 1
                if self.cursor == tool.FRAME_BYTES and self.changes:
                    self.changes -= 1
                    self.generation += 1
            self.reply = b"W" + request[1:] + data + bytes(((sum(data) + self.bad_checksum) & 255,))

    def read(self, size, _):
        fragment = min(size, 7)
        data, self.reply = self.reply[:fragment], self.reply[fragment:]
        return data


class ScreenshotCapture(unittest.TestCase):
    def test_clone_retries_screen_changes_and_encodes_indexed_png(self):
        port = ClonePort(changes=1)
        progress = []
        pixels = tool.capture(tool.Radio(port), progress.append)
        self.assertEqual(port.state, "closed")
        self.assertEqual(port.blocks, 2 * tool.FRAME_BYTES // 32)
        self.assertEqual(len(progress), 1)
        image = tool.png(pixels)
        self.assertEqual(image[:8], b"\x89PNG\r\n\x1a\n")
        chunks = {}
        offset = 8
        while offset < len(image):
            length, name = unpack_from(">I4s", image, offset)
            payload = image[offset + 8:offset + 8 + length]
            self.assertEqual(unpack_from(">I", image, offset + 8 + length)[0], crc32(name + payload))
            chunks[name] = payload
            offset += 12 + length
        self.assertEqual(unpack_from(">IIBB", chunks[b"IHDR"]), (160, 128, 4, 3))
        palette = chunks[b"PLTE"]
        self.assertEqual(palette[12 * 3:13 * 3], b"\xff\x00\x00")
        self.assertEqual(palette[10 * 3:11 * 3], b"\x00\xff\x00")
        self.assertEqual(palette[9 * 3:10 * 3], b"\x00\x00\xff")
        rows = decompress(chunks[b"IDAT"])
        self.assertEqual(rows, (b"\x00" + port.frame[:80]) * 128)

    def test_stock_and_incomplete_frame_fail_before_reading_pixels(self):
        for attribute, value, error in (("marker", bytes(8), "no.*advertise"),
                                        ("covered", 37, "37/20,480")):
            port = ClonePort()
            setattr(port, attribute, value)
            with self.assertRaisesRegex(RuntimeError, error):
                tool.capture(tool.Radio(port))
            self.assertEqual((port.blocks, port.state), (0, "closed"))

    def test_unstable_frame_and_bad_checksum_fail(self):
        for port, error in ((ClonePort(changes=3), "stable frame"), (ClonePort(), "checksum")):
            port.bad_checksum = error == "checksum"
            with self.assertRaisesRegex(RuntimeError, error):
                tool.capture(tool.Radio(port))
            self.assertEqual(port.state, "closed")

    def test_cursor_mismatch_is_rejected(self):
        port = ClonePort()
        port.bad_cursor = True
        with self.assertRaisesRegex(RuntimeError, "stable frame"):
            tool.capture(tool.Radio(port))
        self.assertEqual(port.state, "closed")
