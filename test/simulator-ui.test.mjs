import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
// Minimal DOM adapter for the actual entry point. No radio, browser or media permissions.
test('autoplay, PTT pause, pointer cancellation, user takeover and file picker',async()=>{
const html=fs.readFileSync(new URL('../dist/simulator/index.html',import.meta.url),'utf-8');
const events={},gestures={};
let frame;
class Node{
 constructor(){this.classList={toggle(){},add(){},remove(){}};this.style={};this.dataset={};this.children=[]}
 setAttribute(key,value){this[key]=value}
 append(n){this.children.push(n)}
 appendChild(n){this.append(n);return n}
 getContext(){return {fillRect(){},clearRect(){},lineTo(){},beginPath(){},stroke(){}}}
 add(){}
 setPointerCapture(){}
 focus(){document.activeElement=this}
 querySelectorAll(){return [...Object.values(el).filter(e=>e.dataset.key),...el.pad.children,...el.face.children]}
 showModal(){this.open=true}
 close(){this.open=false}
}
const el={};
for(const [,id] of html.matchAll(/id="([^"]+)"/g))el[id]=new Node();
for(const [,key] of html.matchAll(/data-key="([^"]+)"/g)){el[key]=new Node();el[key].dataset.key=key}
const dev=new Node();
Object.assign(globalThis,{document:{getElementById(id){return el[id]},createElement(){return new Node()},querySelector(){return dev},addEventListener(k,v){gestures[k]=v}},window:{addEventListener(k,v){events[k]=v}},Option:Node,location:{search:'?demo=tour&reader=1'},requestAnimationFrame(cb){frame=cb}});
let ctx,contexts=0,resumes=0,allowed=false,micCalls=0;
const media=[];
globalThis.fetch=async url=>{
  if(/(sample.mp3|voice.h9say)$/.test(url.pathname))media.push(url.pathname);
  return new Response(fs.readFileSync(url));
};
Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia(){micCalls++;throw Error('Unexpected microphone request')}}});
globalThis.AudioContext=class{
 constructor(){ctx=this;contexts++;this.state='suspended';this.sampleRate=48000}
 createGain(){return this.output={gain:{},connect(){}}}
 resume(){
   resumes++;
   if(!allowed)return new Promise(()=>{}); // A blocked resume may never settle.
   this.state='running';this.onstatechange?.();return Promise.resolve();
 }
 async decodeAudioData(){return {}}
 createBufferSource(){return {start(){},stop(){},connect(){},disconnect(){}}}
 createScriptProcessor(){return {disconnect(){},connect(){}}}
 createBuffer(ch,n){return {getChannelData(){return new Float32Array(n)}}}
};
await import('../dist/simulator/app.mjs');
assert.equal(contexts,1);assert.equal(resumes,1);
assert.equal(el.level.textContent,'Tap for sound');
assert.equal(el.sound.textContent,'Mute');
allowed=true;
gestures.pointerdown({target:dev});
assert.equal(resumes,2);assert.equal(el.level.textContent,'Listening');
assert.equal(ctx.output.gain.value,0.6);
el.sound.onclick();
assert.equal(el.sound.ariaPressed,'true');assert.equal(el.sound.textContent,'Unmute');
ctx.state='suspended';
gestures.keydown({target:dev});
assert.equal(resumes,2);assert.equal(ctx.output.gain.value,0);

let time=performance.now();
const advance=ms=>{for(let i=0;i<ms;i+=50)frame(time+=50)};
assert.equal(dev.querySelectorAll().length,26);
advance(20600);assert.equal(el.state.textContent,'TX');
el.play.onclick();assert.equal(el.state.textContent,'STANDBY');
el.play.onclick();assert.equal(el.state.textContent,'TX');
advance(8500);assert.equal(el.chapter.textContent,'Your turn');
assert.equal(ctx.output.gain.value,0);
el.sound.onclick();
assert.equal(el.sound.ariaPressed,'false');assert.equal(el.sound.textContent,'Mute');
assert.equal(ctx.output.gain.value,0.6);assert.equal(resumes,3);
ctx.state='suspended';gestures.keydown({target:dev});
assert.equal(resumes,4);assert.equal(contexts,1);assert.equal(media.length,2);
el.phrase.value='Meet me at the trailhead.';
await el.speechForm.onsubmit({preventDefault(){}});
assert.equal(el.level.textContent,'Playback');
el.stopPhrase.onclick();assert.equal(el.level.textContent,'Listening');
assert.equal(micCalls,0);
const tap={button:0,pointerId:5,preventDefault(){}};
el.ptt.onpointerdown(tap);assert.equal(el.state.textContent,'TX');
el.ptt.onpointercancel(tap);assert.equal(el.state.textContent,'STANDBY');
el.restart.onclick();advance(2500);
el.pad.children[0].onpointerdown(tap);el.pad.children[0].onpointerup(tap);
assert.equal(el.chapter.textContent,'Manual control');
// Native activation must not depend on pointer events or a simulated hold.
assert.ok(!dev.hidden&&!el.readerMode&&!el.readerPanel);
const controls=dev.querySelectorAll();
const control=key=>controls.find(b=>b.dataset.key===key);
const tapKey=key=>control(key).onclick({detail:0});
assert.equal(controls.length,26);
for(const b of controls)assert.ok(b['aria-label']||html.includes('data-key="'+b.dataset.key+'"'));
assert.equal(el.power['aria-pressed'],'true');
// The click following the physical press above must not operate Menu twice.
control('menu').onclick({detail:1});
assert.match(el.displayText.textContent,/RADIO SETTINGS/);
tapKey('back');
control('up').onclick({detail:1}); // assistive click without pointer events
assert.match(el.displayText.textContent,/Calling/);
tapKey('down');
el.repeatDisplay.onclick();
const wait=()=>new Promise(resolve=>setTimeout(resolve,120));
await wait();
assert.match(el.reader.textContent,/Side A.*Cross Mountain.*Side B/);
tapKey('menu');tapKey('up');tapKey('menu');
await wait();
assert.match(el.reader.textContent,/Voice guidance.*Off.*1 of 7/);
tapKey('back');tapKey('back');
el.holds=new Node();el.shortcutsEnabled=new Node();
el.guide.onclick();
assert.equal(el.holds.children.length,7);
el.shortcutsEnabled.checked=false;
el.shortcutsEnabled.onchange();
el.holds.children[0].onclick();
assert.equal(document.activeElement,control('back'));
assert.match(el.displayText.textContent,/Quick Change/);
events.keydown({key:'ArrowDown',preventDefault(){assert.fail('Disabled shortcut intercepted')}});
tapKey('back');
tapKey('ptt');
assert.equal(el.state.textContent,'TX');
assert.equal(el.ptt['aria-pressed'],'true');
assert.match(el.displayText.textContent,/Simulated transmit/);
events.blur();
assert.equal(el.state.textContent,'STANDBY');
tapKey('ptt');tapKey('ptt');
assert.equal(el.state.textContent,'STANDBY');
tapKey('ptt');
await new Promise(resolve=>setTimeout(resolve,3050));
assert.equal(el.ptt['aria-pressed'],'false');
assert.equal(el.state.textContent,'STANDBY');
assert.equal(micCalls,0);
el.file=new Node();el.problem=new Node();el.builtin=new Node();el.load.onclick();
const file=new URL('../firmware-research/module-loader/build/v0.2.0-41-speech/h9-toolbox-0.2.0-41-OFFLINE.fw',import.meta.url);
if(!fs.existsSync(file))return;
const buf=fs.readFileSync(file);
el.file.files=[{size:buf.length,arrayBuffer:async()=>buf}];await el.file.onchange();
assert.equal(el.build.textContent,'Toolbox 0.2.0');assert.match(el.version.textContent,/1.0.41/);
el.restart.onclick();advance(29000);
assert.match(el.diagnostics.textContent,/Pi32 instructions/);
assert.equal(el.chapter.textContent,'Your turn');
});
