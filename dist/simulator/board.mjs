// Browser host for the same C menu, channel editor, graphics and app loops
// compiled by firmware-research/simulator. Only prebuilt local WASM is run.
import {rawKeys} from './firmware.mjs';
import {buildBundle} from '../apps/bundle.mjs';
const decoder=new TextDecoder();
export class Board{
  constructor(module,onMessage=()=>{}){
    this.key=0;this.finished=false;this.caption='';this.sleep=0;
    const read=p=>{
      if(!p)return '';
      const bytes=new Uint8Array(this.w.memory.buffer,p,160);
      const end=bytes.indexOf(0);
      return decoder.decode(bytes.subarray(0,end<0?160:end));
    };
    this.w=new WebAssembly.Instance(module,{env:{
      read_key:()=>this.key,
      wait_ticks:n=>{
        if(this.w.asyncify_get_state()===2){this.w.asyncify_stop_rewind();return}
        this.sleep=Math.max(1,n)*10;
        const stack=this.w.stack();
        new Uint32Array(this.w.memory.buffer,stack,2).set([stack+8,stack+32776]);
        this.w.asyncify_start_unwind(stack);
      },
      position:(page,item,count,editing,channel)=>{
        this.position={page:read(page),item,count,editing:!!editing,channel};
      },
      message:(label,value,notice,mode)=>{
        this.row={label:read(label),value:read(value),notice:read(notice)};
        this.caption=[read(label),read(value),read(notice)].filter(v=>v&&v!=='>').join(' ');
        onMessage(this.caption,mode);
      }
    }}).exports;
    if(this.w.data){
      this.data=new Uint8Array(this.w.memory.buffer,this.w.data(),0x6100);
      this.names=new Uint8Array(this.w.memory.buffer,this.w.labels(),6400);
    }
    this.pixels=new Uint8Array(this.w.memory.buffer,this.w.pixels(),40960);
  }
  run(){
    if(this.finished)return;
    if(this.waiting)this.w.asyncify_start_rewind(this.w.stack());
    const result=this.w.run();
    this.waiting=this.w.asyncify_get_state()===1;
    if(this.waiting)this.w.asyncify_stop_unwind();
    else{this.finished=true;this.result=result}
  }
  advance(ms){
    this.sleep-=ms;
    for(let i=0;i<30&&!this.finished&&this.sleep<=0;i++){
      const late=this.sleep;
      this.run();
      this.sleep+=late;
    }
  }
  press(key){
    this.key=rawKeys[key]||0;
    this.run();this.run();
    this.key=0;
    this.run();this.run();
  }
  paint(canvas){
    const ctx=canvas.getContext('2d');
    if(!ctx.putImageData)return;
    const image=this.image??=ctx.createImageData(160,128);
    for(let j=0,i=0;i<this.pixels.length;i+=2){
      const v=this.pixels[i]*256+this.pixels[i+1];
      image.data[j++]=(v>>11)*255/31;
      image.data[j++]=((v>>5)&63)*255/63;
      image.data[j++]=(v&31)*255/31;
      image.data[j++]=255;
    }
    ctx.putImageData(image,0,0);
  }
}
import {toneCodes} from './tones.mjs';
const bindings=[0,2,4,1,3,5];
export function enterMenu(r,board,pack){
  const d=board.data;
  if(r.config)d.set(r.config);
  else {
    d[7978]=7;d[3240]=0x44;
    d.set([10,9,0,0,3,0],3216);
  }
  d[12412]=r.aprs;d[3241]=r.sql;d[7968]=r.gain;d[3235]=(d[3235]&~4)|(r.dual<<2);d[0x6007]=r.mode;
  const v=new DataView(d.buffer,d.byteOffset,d.length);
  for(const c of [...r.channels,...r.vfo]){
    const i=r.vfo.indexOf(c),n=i<0?c.num*16:0x1950+i*16;
    const bcd=hz=>Number.parseInt(String(Math.round(hz/10)),16);
    v.setUint32(n,bcd(c.hz),true);
    if(i<0){
      v.setUint32(n+4,bcd(c.hz+c.offset*1000),true);
      board.names.set(new TextEncoder().encode(c.name).slice(0,32),32*c.num);
      d.set(new TextEncoder().encode(c.shortName||c.name).slice(0,8),0xd40+(c.num-1)*8);
      d[0x1900+((c.num-1)>>3)]|=1<<((c.num-1)%8);
    }else {
      v.setUint32(0xcb0+4*i,bcd(Math.abs(c.offset)*1000),true);
      d[n+14]=(d[n+14]&~3)|(c.offset<0?1:c.offset>0?2:0);
    }
    v.setUint16(n+8,toneCodes[c.rxTone]??65535,true);
    v.setUint16(n+10,toneCodes[c.txTone]??65535,true);
    d[n+14]=(d[n+14]&~56)|(c.power<<4)|(c.width<<3);
    d[n+13]=(d[n+13]&~4)|(c.busy<<2);
  }
  const bytes=pack||buildBundle([{name:'MENU',body:new Uint8Array(8),entry:0,bss:0}]);
  new Uint8Array(board.w.memory.buffer,board.w.chip(),bytes.length).set(bytes);
  board.run();
}
export function syncMenu(r,board){
  const d=board.data,bits=d[0x6008];
  r.aprs=d[12412];r.extra=[16,8,4].map(mask=>!!(d[3243]&mask));
  r.sql=d[3241];r.gain=d[7968];r.dual=(d[3235]>>2)&1;r.mode=d[0x6007];
  r.voice=bits&1;r.terse=!!(bits&2);r.noChannels=!!(bits&4);r.noMenus=!!(bits&8);
  r.contrast=!!(bits&16);r.promptLevel=bits>>5;r.textSize=d[0x6006];
  bindings.forEach((dest,i)=>{
    const code=d[3216+i];
    r.assigned[dest]=code===10?0:code===9?2:code===3&&i>=3?1:5;
  });
  if(!board.finished)return;
  r.config=d.slice();
  const v=new DataView(d.buffer,d.byteOffset,d.length);
  const activeNumbers=r.index.map(i=>r.channels[i]?.num);
  const memories=new Map(r.channels.map(c=>[c.num,c]));
  for(let num=1;num<=199;num++){
    if(!(d[0x1900+((num-1)>>3)]&(1<<((num-1)%8))))memories.delete(num);
    else if(!memories.has(num))memories.set(num,{num,offset:0});
  }
  r.channels=[...memories.values()].sort((a,b)=>a.num-b.num);
  r.index=activeNumbers.map(n=>Math.max(0,r.channels.findIndex(c=>c.num===n)));
  if(!r.channels.length)r.memory=[false,false];
  const hz=n=>Number(v.getUint32(n,true).toString(16))*10;
  for(const c of [...r.channels,...r.vfo]){
    const i=r.vfo.indexOf(c),n=i<0?c.num*16:0x1950+i*16;
    if(hz(n)>=18e6&&hz(n)<=600e6)c.hz=hz(n);
    if(i<0){
      if(hz(n+4)>0)c.offset=(hz(n+4)-c.hz)/1000;
      const name=decoder.decode(board.names.subarray(c.num*32,c.num*32+32)).split('\0')[0];
      const at=0xd40+(c.num-1)*8;
      c.shortName=decoder.decode(d.subarray(at,at+8)).split('\0')[0];
      c.name=name||c.shortName;
    }else{
      c.offset=([0,-1,1,0][d[n+14]&3])*hz(0xcb0+4*i)/1000;
    }
    c.width=(d[n+14]>>3)&1;c.power=(d[n+14]>>4)&3;c.busy=(d[n+13]>>2)&1;
    for(const k of ['rx','tx']){
      const code=v.getUint16(n+(k==='rx'?8:10),true);
      c[k+'Tone']=toneCodes.indexOf(code);
    }
  }
}
