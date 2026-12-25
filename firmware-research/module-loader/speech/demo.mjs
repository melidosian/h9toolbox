// Compile a self-contained, offline listening test from the production C engine.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildDirectory, completeBlock, COMPLETE_OFFSET } from '../../../dist/doom/upload.mjs';
import { validateVoicePack } from './install.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const pack = readFileSync(process.argv[2]);
validateVoicePack(pack);
const { sector } = await buildDirectory(pack, 'H9 speech v1');
sector.set(completeBlock(), COMPLETE_OFFSET);
mkdirSync(root+'build/speech',{recursive:true});
execFileSync(process.env.ZIG || 'zig', ['cc','-target','wasm32-freestanding','-Oz','-fno-builtin',
  '-nostdlib','-Wl,--no-entry', ...['image','input','mount','begin','chunk'].map(x=>'-Wl,--export='+x),
  '-Imodules/common','speech/preview.c','modules/common/speech.c','modules/common/flash_pages.c',
  '-o','build/speech/preview.wasm'],{cwd:root});
const wasm = readFileSync(root+'build/speech/preview.wasm');
const image = Buffer.concat([sector,pack]);
const {instance:{exports:engine}} = await WebAssembly.instantiate(wasm);
const ram = new Uint8Array(engine.memory.buffer);
ram.set(image,engine.image());
if (!engine.mount()) throw Error('Failed to mount pack');
if (process.argv[4]) {
  const pcm = [];
  for (const text of ['SIDE A CHANNEL 12 CROSS MOUNTAIN 145.470 BATTERY 50 % POWER LOW DUAL WATCH ON APRS ON','SQUELCH 3 SAVED']) {
    ram.set(Buffer.from(text+'\0'),engine.input());
    engine.begin();
    for (let p; (p=engine.chunk());) pcm.push(ram.slice(p,p+128));
  }
  if (!Buffer.concat(pcm).equals(readFileSync(process.argv[4]))) throw Error('PCM mismatch');
  console.log('WASM and native bench samples match');
}
const license = readFileSync(root+'../../dist/simulator/LICENSE.speech.txt','utf8');
const template = readFileSync(root+'speech/preview.html','utf8')
  .replace('</footer>', '<details><summary>Speech model license</summary><pre>'+license+'</pre></details></footer>');
writeFileSync(process.argv[3], template.replace('__ENGINE__',wasm.toString('base64'))
                                     .replace('__IMAGE__',image.toString('base64')));
