import assert from 'node:assert/strict';
import test from 'node:test';
import {BenchAudio} from '../dist/simulator/audio.mjs';

// Exercise the browser adapter without a live mic, real audio output or a
// platform-specific user agent. A reported running context may still be idle.
function bench(t,mode='normal'){
  const log=[];
  let sessionType='auto',track,ended=false;
  const session={
    get type(){return sessionType},
    set type(value){
      if(mode==='restricted')throw Error('Unsupported');
      sessionType=value;
      log.push(value);
    }
  };
  const device={async getUserMedia(){
    log.push('request');
    track={enabled:true,stop(){log.push('stopped')}};
    return {getTracks:()=>[track]};
  }};
  const fakeNavigator={mediaDevices:device};
  if(mode!=='absent')fakeNavigator.audioSession=session;
  class Context{
    state='running';sampleRate=48000;destination={};
    constructor(){log.push('context')}
    createGain(){return {gain:{},connect(){}}}
    createBuffer(ch,n){return {length:n}}
    createBufferSource(){return {
      connect(){this.connected=true},disconnect(){},stop(){},
      start(){assert.ok(this.connected);log.push(this.buffer.length===1?'prime':'play');this.onended?.()}
    }}
    createScriptProcessor(){return {connect(){},disconnect(){}}}
    async decodeAudioData(){return {length:2000}}
    async resume(){log.push('resume');this.state='running'}
  }
  const replacements={
    navigator:fakeNavigator, AudioContext:Context,document:{hidden:false},
    fetch:async url=>{
      if(url.pathname.endsWith('sample.mp3'))return new Response(new Uint8Array(1));
      return new Promise(()=>{}); // Speech pack never finishes downloading.
    }
  };
  for(const [name,value] of Object.entries(replacements)){
    const before=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{configurable:true,value});
    t.after(()=>{if(before)Object.defineProperty(globalThis,name,before);else delete globalThis[name]});
  }
  const radio={on:true,vol:6,source:{}};
  const a=new BenchAudio(()=>radio,released=>{if(released)ended=true});
  a.start();
  t.after(()=>{clearTimeout(a.timeout);clearTimeout(a.settle)});
  return {a,log,device,session,track:()=>track,ended:()=>ended};
}

test('playback is selected before construction and the first gesture primes an idle running context',async t=>{
  const {a,log}=bench(t);
  assert.deepEqual(log,['playback','context']);
  a.wake(true);a.wake(true);
  assert.deepEqual(log,['playback','context','prime']);
  await a.route(false);
  assert.equal(log.at(-1),'play');
  assert.ok(!log.includes('request'));
  a.ctx.state='interrupted';a.ctx.onstatechange();
  a.wake(true);
  assert.deepEqual(log.slice(-2),['resume','prime']);
  a.setMuted(true);
  a.wake(true);
  assert.equal(a.speaker.gain.value,0);
});
test('manual release stops all capture before restoring playback and retries delayed iOS route changes',async t=>{
  const {a,log,track,session}=bench(t);
  await a.toggleMic();
  assert.equal(track().enabled,false);
  assert.equal(session.type,'play-and-record');
  a.wake(true);
  assert.equal(session.type,'play-and-record');
  await a.toggleMic();
  assert.deepEqual(log.slice(-3),['stopped','playback','prime']);
  session.type='auto';
  await new Promise(resolve=>setTimeout(resolve,300));
  assert.equal(session.type,'playback');
  assert.equal(a.stream,null);
});
test('device loss and permission denial restore the playback session',async t=>{
  const {a,session,device,track,ended}=bench(t);
  await a.toggleMic();
  track().onended();
  assert.ok(ended());
  assert.equal(session.type,'playback');
  device.getUserMedia=async()=>{throw Error('Denied')};
  await assert.rejects(a.toggleMic(),/Denied/);
  assert.equal(session.type,'playback');
  assert.ok(!a.requesting&&!a.stream);
});
test('stale mic grants are stopped, and pending permission cannot open two streams',async t=>{
  const {a,device,log,session}=bench(t);
  const grant=device.getUserMedia;
  let answer;
  device.getUserMedia=()=>new Promise(resolve=>{answer=resolve});
  const pending=a.toggleMic();
  await a.toggleMic();
  a.releaseMic();
  answer(await grant());
  await pending;
  assert.deepEqual(log.slice(-2),['stopped','playback']);
  assert.ok(!a.stream&&!a.requesting);
  assert.equal(session.type,'playback');
});
for(const mode of ['absent','restricted']){
  test('RX still works when audio session control is '+mode,async t=>{
    const {a,log}=bench(t,mode);
    a.wake(true);
    await a.route(false);
    assert.deepEqual(log,['context','prime','play']);
  });
}
