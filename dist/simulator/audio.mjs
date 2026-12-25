import {openSpeech} from './speech.mjs';
// Speech-only baseband model, no network, USB, Bluetooth or RF device APIs.
// Input is a recording or a locally authorized microphone. No test oscillator.
export class VoicePath {
  constructor(rate){
    this.rate=rate; this.lastIn=this.hp=this.lp=this.prev=this.de=this.phase=0;
    this.i=1;this.q=0;
  }
  process(input,out,narrow,gain){
    const high=Math.exp(-2*Math.PI*300/this.rate);
    const low=1-Math.exp(-2*Math.PI*(narrow?2500:3100)/this.rate);
    const k=2*Math.PI*(narrow?2500:5000)/this.rate;
    const pre=Math.exp(-1/(this.rate*75e-6));
    for(let n=0;n<input.length;n++){
      const x=input[n]*gain;
      this.hp=high*(this.hp+x-this.lastIn);this.lastIn=x;
      this.lp+=low*(this.hp-this.lp);
      // Matched pre-emphasis and de-emphasis, limited peak deviation.
      const mod=Math.tanh((this.lp-pre*this.prev)/(1-pre));
      this.prev=this.lp;
      this.phase=(this.phase+k*mod)%(2*Math.PI);
      const i=Math.cos(this.phase),q=Math.sin(this.phase);
      const demod=Math.atan2(q*this.i-i*this.q,i*this.i+q*this.q)/k;
      this.i=i;this.q=q;
      this.de+=(1-pre)*(demod-this.de);
      out[n]=this.de;
    }
  }
}
// WebKit may otherwise leave Web Audio in the receiver/communication
// category after capture. This is a routing hint, never an output override.
function session(type){
  try{
    const api=globalThis.navigator?.audioSession;
    if(api&&api.type!==type)api.type=type;
  }catch{ /* Unsupported or restricted in this browser. */ }
}
async function asset(file){
  const res=await fetch(new URL(file,import.meta.url));
  if(!res.ok)throw Error('Audio unavailable');
  return res.arrayBuffer();
}
export class BenchAudio{
  constructor(getRadio,changed){
    this.radio=getRadio;this.changed=changed;this.enabled=false;this.muted=false;this.generation=0;
    this.clip=null; this.samples=new Float32Array(512);
  }
  loadSample(){
    if(!this.media){
      this.media=asset('sample.mp3').then(bytes=>this.ctx.decodeAudioData(bytes))
        .catch(()=>{this.media=null;return null});
    }
    return this.media;
  }
  loadSpeech(){
    if(!this.speech){
      this.speech=Promise.all(['speech.wasm','voice.dir','voice.h9say'].map(asset))
        .then(files=>openSpeech(...files))
        .catch(()=>{this.speech=null;return null});
    }
    return this.speech;
  }
  // A load-time resume can stay pending indefinitely. Never await it before
  // retrying inside a real interaction. Safari can even report "running"
  // before it has started rendering any audio.
  wake(gesture=false){
    const c=this.ctx;
    if(!c||this.muted||document.hidden)return;
    if(!this.stream&&!this.requesting)session('playback');
    if(c.state!=='running'){
      this.primed=false;
      try{c.resume().catch(()=>{})}catch{}
    }
    if(!gesture||this.primed)return;
    try{
      // Prime the output synchronously, before any fetch or decode awaits.
      // One zero-filled frame, disconnected immediately after it renders.
      const node=c.createBufferSource();
      node.buffer=c.createBuffer(1,1,c.sampleRate);
      node.connect(c.destination);
      node.onended=()=>{
        node.disconnect();
        this.primed=c.state==='running';
      };
      node.start();
    }catch{ /* A later gesture can retry. */ }
  }
  start(gesture=false){
    const Context=globalThis.AudioContext||globalThis.webkitAudioContext;
    if(!Context)return;
    if(!this.ctx){
      if(!this.muted)session('playback');
      const c=this.ctx=new Context();
      c.onstatechange=()=>{
        if(c.state!=='running')this.primed=false;
        this.changed();
      };
      this.speaker=c.createGain();this.speaker.connect(c.destination);
    }
    this.enabled=true;
    this.volume();
    this.wake(gesture);
    // RX can play as soon as the sample is ready. A slow or damaged voice
    // pack must not block the receiver, microphone, or local TX replay.
    this.loadSample();
    this.loadSpeech();
  }
  setMuted(muted){
    this.muted=muted;
    this.volume();
    // Discard a pending announcement or replay, leaving RX and TX running.
    if(muted&&!this.radio().tx&&!this.radio().source.active)this.stop();
  }
  get audible(){return this.enabled&&!this.muted&&this.ctx.state==='running'}
  volume(){if(this.speaker)this.speaker.gain.value=this.enabled&&!this.muted&&this.radio().on?this.radio().vol/10:0}
  stop(){
    this.generation++;
    if(this.player){this.player.onended=null;this.player.stop();this.player.disconnect();this.player=null}
    if(this.processor){this.processor.onaudioprocess=null;this.processor.disconnect();this.processor=null}
    this.input?.disconnect();this.input=null;
    this.stream?.getTracks().forEach(t=>t.enabled=false);
    this.samples.fill(0);
    if(this.recorded?.length){
      const b=this.ctx.createBuffer(1,this.recorded.length*1024,this.ctx.sampleRate);
      this.recorded.forEach((chunk,i)=>b.copyToChannel(chunk,0,i*1024));
      this.clip=b;
    }
    this.recorded=null;
  }
  play(buffer){
    const node=this.player=this.ctx.createBufferSource();
    node.buffer=buffer;node.connect(this.speaker);node.start();
    node.onended=()=>{this.stop();this.changed()};
  }
  async speak(text){
    if(!this.enabled||this.muted||this.radio().tx||this.radio().source.active)return;
    this.stop();const id=this.generation;
    const speak=await this.loadSpeech();
    if(id!==this.generation)return;
    if(!speak)throw Error('Voice pack unavailable');
    const samples=speak(text);
    if(!samples.length)return;
    const b=this.ctx.createBuffer(1,samples.length,11025);
    const data=b.getChannelData(0);
    const scale=2**-(this.radio().promptLevel||0)/32768;
    for(let i=0;i<samples.length;i++)data[i]=samples[i]*scale;
    this.play(b);this.changed();
  }
  restorePlayback(gesture){
    clearTimeout(this.settle);
    this.primed=false;
    session('playback');
    this.wake(gesture);
    // iOS can finish tearing down capture asynchronously. Do not disturb
    // a new capture session or restart playback in a hidden tab.
    this.settle=setTimeout(()=>{
      if(!this.stream&&!this.requesting&&!document.hidden)this.wake();
    },250);
  }
  async toggleMic(){
    if(this.stream){this.releaseMic(true);return}
    if(this.requesting)return;
    clearTimeout(this.settle);
    this.requesting=true;
    const id=this.generation;
    // Let WebKit negotiate the input only after explicit microphone use.
    session('auto');
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,autoGainControl:false,noiseSuppression:false},video:false});
      const tracks=stream.getTracks();
      if(document.hidden||id!==this.generation||!this.radio().on){
        tracks.forEach(t=>t.stop());
        return;
      }
      this.stream=stream;
      session('play-and-record');
      const ended=()=>{
        if(this.stream!==stream)return;
        this.releaseMic();
        this.changed(true);
      };
      for(const track of tracks){
        track.enabled=false;
        track.onended=ended;
      }
      this.timeout=setTimeout(ended,120000);
    }finally{
      this.requesting=false;
      if(!this.stream)this.restorePlayback(false);
    }
  }
  releaseMic(gesture=false){
    clearTimeout(this.timeout);
    this.stop();
    if(!this.stream)return;
    for(const track of this.stream.getTracks()){
      track.onended=null;
      track.stop();
    }
    this.stream=null;
    this.restorePlayback(gesture);
  }
  replay(){if(this.clip&&this.enabled&&!this.muted&&!this.radio().tx){this.stop();this.play(this.clip)}}
  async route(tx){
    this.stop();
    const id=this.generation;
    if(!this.enabled)return;
    const c=this.ctx,mic=tx&&this.stream;
    const sample=mic?null:await this.loadSample();
    if(id!==this.generation)return;
    if(!mic&&!sample)throw Error('Sample unavailable');
    const source=this.input=mic?c.createMediaStreamSource(this.stream):c.createBufferSource();
    if(mic)this.stream.getTracks().forEach(t=>t.enabled=true);
    else {source.buffer=sample;source.loop=true;this.player=source}
    const dsp=new VoicePath(c.sampleRate);
    if(tx){this.recorded=[];this.clip=null}
    const proc=this.processor=c.createScriptProcessor(1024,1,1);
    proc.onaudioprocess=e=>{
      if(this.generation!==id)return;
      const r=this.radio(),rx=r.receive;
      const channel=tx?r.ch:r.line(rx.side);
      const pcm=new Float32Array(1024);
      dsp.process(e.inputBuffer.getChannelData(0),pcm,channel.width,tx?10**((r.gain-3)*3/20):1);
      if(tx&&r.tx){
        if(this.recorded.length*1024<c.sampleRate*30)this.recorded.push(pcm);
      }else if(!tx&&rx.audible)e.outputBuffer.getChannelData(0).set(pcm);
      else pcm.fill(0);
      this.samples.set(pcm.subarray(0,512));
    };
    source.connect(proc);proc.connect(this.speaker);
    if(!mic)source.start();
  }
}
