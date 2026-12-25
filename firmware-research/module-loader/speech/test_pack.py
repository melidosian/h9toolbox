"""Run with python3 -m unittest speech.test_pack from module-loader."""
import binascii
import string
import struct
import subprocess
import tempfile
import unittest
from pathlib import Path

from .pack import pack, RATE

ROOT = Path(__file__).resolve().parent.parent


class SpeechTests(unittest.TestCase):
    def test_production_voice(self):
        # Feed the real pack into the C reader without a radio or any private files.
        sim = ROOT.parents[1] / 'dist/simulator'
        with tempfile.TemporaryDirectory() as d:
            dest = Path(d)
            chip = dest / 'chip.bin'
            with chip.open('wb') as out:
                out.truncate(1<<24)
                out.seek(0xa1f000)
                out.write((sim / 'voice.dir').read_bytes())
                out.write((sim / 'voice.h9say').read_bytes())
            subprocess.run(['sh','speech/host.sh'],cwd=ROOT,check=True)
            for text in ['Prompt volume half','Meet me at the trailhead after lunch.',
                         'KD9CRQ 145.470','Sunrise rainbow butterfly','APRS on']:
                result = dest / 'speech.raw'
                subprocess.run(['build/speech/bench',chip,result,text],cwd=ROOT,
                               check=True,timeout=30)
                js = """import {openSpeech} from './speech.mjs';
                        import {readFileSync} from 'node:fs';
                        const speak=await openSpeech(...['speech.wasm','voice.dir','voice.h9say']
                          .map(f=>readFileSync(f)));
                        process.stdout.write(Buffer.from(speak(process.argv[1]).buffer));"""
                rendered = subprocess.check_output(['node','--input-type=module','-e',js,text],
                                                    cwd=sim,timeout=30)
                self.assertTrue(len(rendered)>128)
                self.assertTrue(result.read_bytes()==rendered,text)

    def test_records(self):
        pcm = bytes(258)
        data = pack({"A": pcm}, {"AA": ["A"]*8}, 1)
        self.assertEqual(len(data), 4*260)
        self.assertEqual(struct.unpack_from("<8s4H",data,4), (b"H9SAY001",RATE,2,2,1))
        for i in range(4):
            start = i*260
            self.assertEqual(struct.unpack_from("<HH",data,start),
                             (i,binascii.crc_hqx(data[start+4:start+260],0)))
        self.assertEqual(struct.unpack_from("<16H",data,260+4+64+32), (2,2)*8)

    def test_invalid(self):
        silent = {"A": bytes(2)}
        for args in [({},), ({"A":b""},), ({"A":b"x"},), ({"lower":bytes(2)},),
                     (silent,{"A":["A"]}), (silent,{"B":["A"]*9}), (silent,{"B":["Z"]}),
                     (silent,{},0), ({k:bytes(RATE*20) for k in string.ascii_uppercase},)]:
            with self.assertRaises(ValueError):
                pack(*args)

    def test_silent_round_trip(self):
        # The checkout does not need any recordings, firmware or personal data.
        with tempfile.TemporaryDirectory() as d:
            path = Path(d)
            tokens = string.ascii_uppercase + string.digits + ".%@+-/&"
            data = pack({k:bytes(1024) for k in tokens}, {"MTN":list("MOUNTAIN")})
            (path/"test.h9say").write_bytes(data)
            subprocess.run(["node", "speech/simulate.mjs",path/"test.h9say",path/"chip.bin"],
                           cwd=ROOT,check=True,timeout=90)
            subprocess.run(["sh","speech/host.sh"],cwd=ROOT,check=True,timeout=90)
            subprocess.run(["build/speech/bench",path/"chip.bin",path/"demo.raw"],
                           cwd=ROOT,check=True,timeout=30)
            self.assertGreater((path/"demo.raw").stat().st_size,0)
            subprocess.run(["build/speech/bench",path/"chip.bin",path/"name.raw","MTN"],
                           cwd=ROOT,check=True,timeout=30)
            self.assertEqual((path/"name.raw").read_bytes(),bytes(8192))


if __name__ == "__main__":
    unittest.main()
