import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {openSpeech} from '../dist/simulator/speech.mjs';
import {validateVoicePack} from '../firmware-research/module-loader/speech/install.mjs';

const file=path=>readFileSync(new URL('../'+path,import.meta.url));
const [wasm,dir,pack]=['speech.wasm','voice.dir','voice.h9say'].map(s=>file('dist/simulator/'+s));
const speak=await openSpeech(wasm,dir,pack);
const words=new Set();
for(let i=0,n=validateVoicePack(pack);i<n;++i){
  const at=(1+(i>>2))*260+4+(i%4)*64;
  words.add(pack.toString('ascii',at,pack.indexOf(0,at)));
}

test('menu, settings, choices, editor and notifications have recorded pronunciations',()=>{
  const labels=[];
  for(const name of ['radio_settings_catalog.h','radio_actions_catalog.c','radio_settings.c',
    'radio_channel_editor.c','radio_editor.c','radio_speech.c','radio_channels.c','radio_actions.c',
    'radio_aprs.c','radio_quick.c','radio_bluetooth.c','../modules/menu/toolbox_menu.c',
    'radio_tones.h','radio_scan.c','radio_system.c','radio_battery.c','radio_spectrum_ui.c']){
    const src=file('firmware-research/module-loader/menu-replacement/'+name).toString()
      .replace(/#include [^\n]+|_Static_assert\([^;]+;|RADIO_ID\("[^"]+"\)/g,'')
      .replace(/\{\s*"[a-zA-Z]+",\s*(?="[^"]+",\s*\d+,\s*\d+,\s*RADIO_)/g,'{');
    const visible=src.replace(/radio_setting_by_id\("[^"]+"\)/g,'')
      .replace(/(\{\s*"[A-Z ]+",\s*)"[a-z][a-zA-Z]+",/g,'$1');
    for(const line of visible.split('\n')){
      const literals=[...line.matchAll(/"([^"\n]*)"/g)].map(m=>m[1]);
      if(name==='radio_actions_catalog.c')literals.shift();
      labels.push(...literals);
    }
  }
  const tokens=new Set(labels.join(' ').toUpperCase().match(/[A-Z]+/g));
  for(const inputAlphabet of ['ABCD','ABCDEF'])tokens.delete(inputAlphabet);
  assert.ok(tokens.size>360);
  assert.deepEqual([...tokens].filter(token=>!words.has(token)),[]);
  for(const token of ['PROMPT','VOLUME','ACCESSIBILITY','VERBOSITY','SPEECH','CONTRAST']){
    const pcm=speak(token);
    assert.ok(pcm.some(v=>v)&&pcm.length<1.3*11025,token);
  }
});

test('unlisted message words use sounds, callsigns retain individual characters',()=>{
  for(const word of ['trailhead','rainbow','tomato','railway','butterfly']){
    assert.ok(!words.has(word.toUpperCase()));
    const samples=speak(word);
    assert.ok(samples.some(v=>v)&&samples.length<speak([...word].join(' ')).length/2,word);
    assert.deepEqual(samples,speak(word.toUpperCase()+'.'));
  }
  assert.deepEqual(speak('KD9CRQ'),speak('K D 9 C R Q'));
  assert.deepEqual(speak('145.470'),speak('1 4 5 point 4 7 0'));
  assert.deepEqual(speak('rainbow railway'),Int16Array.from([...speak('rainbow'),...speak('railway')]));
  assert.equal(speak('A'.repeat(160)).length,0);
});

test('damaged pronunciation pages fail closed',async()=>{
  const damaged=Buffer.from(pack);
  const base=pack.readUInt16LE(16)-797;
  const root=pack.readUInt16LE(20+2*('R'.charCodeAt(0)-65));
  damaged[(base+(root>>5))*260+4]^=1;
  assert.throws(()=>validateVoicePack(damaged),/Damaged/);
  const read=await openSpeech(wasm,dir,damaged);
  assert.equal(read('rainbow').length,0);
});
