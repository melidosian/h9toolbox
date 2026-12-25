// Native speech.c and its NOR pager, compiled without a radio or browser TTS.
export async function openSpeech(wasm,directory,pack){
  const {instance:{exports:engine}}=await WebAssembly.instantiate(wasm);
  const ram=new Uint8Array(engine.memory.buffer);
  if(directory.byteLength!==4096||pack.byteLength>0x2a0000)throw Error('Invalid speech data');
  ram.set(new Uint8Array(directory),engine.image());
  ram.set(new Uint8Array(pack),engine.image()+4096);
  if(!engine.mount())throw Error('Speech pack could not be mounted');
  return text=>{
    const encoded=new TextEncoder().encode(text);
    if(encoded.length>=160)return new Int16Array();
    ram.set(encoded,engine.input());
    ram[engine.input()+encoded.length]=0;
    engine.begin();
    const chunks=[];
    for(let p;(p=engine.chunk());){
      if(chunks.length>=30000)throw Error('Speech exceeded the playback limit');
      chunks.push(new Int16Array(engine.memory.buffer,p,64).slice());
    }
    const pcm=new Int16Array(64*chunks.length);
    chunks.forEach((chunk,i)=>pcm.set(chunk,64*i));
    return pcm;
  };
}
