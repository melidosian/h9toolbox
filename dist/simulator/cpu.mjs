// Bounded interpreter for the integer Pi32v2 paths used by the TD-H9.
// Guest instructions can only access virtual RAM and read-only mapped images.
import forms from './isa.mjs';

export const APP = 0x1e00100, FAR = 0x1ee5000;
const candidates = Array.from({length:256}, (_,h)=>forms.filter(([,[[mask,value]]])=>
  (h & (mask>>>8)) === value>>>8));
function decode(view, at) {
  const word = view.getUint16(at,true);
  for (const [id,pattern,fields] of candidates[word>>>8]) {
    if (!pattern.every(([m,v],i)=>(view.getUint16(at+2*i,true)&m)===v)) continue;
    const f={};
    for (const [key,positions,type,scale,add] of fields) {
      let n=0;
      for (const bit of positions) n = n*2 + ((view.getUint16(at+(bit>>>4)*2,true) >>> (15-bit%16))&1);
      if(type==='simm' && n>=2**(positions.length-1)) n-=2**positions.length;
      f[key]=n*scale+add;
    }
    return {id, f, size:2*pattern.length};
  }
  throw Error('Unknown opcode at '+at.toString(16));
}
const compare=(op,a,b)=>{
  if(op.endsWith('s')) { a|=0; b|=0; op=op.slice(0,-1); }
  else { a>>>=0; b>>>=0; }
  switch(op){
    case 'eq': return a===b;
    case 'ne': return a!==b;
    case 'gt': return a>b;
    case 'lt': return a<b;
    case 'ge': return a>=b;
    case 'le': return a<=b;
    default: throw Error('Unsupported comparison '+op);
  }
};
export class Pi32 {
  constructor(app,far){
    this.mem=new DataView(new ArrayBuffer(0x30000));
    this.rom=[[APP,app],[FAR,far]].filter(([,v])=>v).map(([a,b])=>[a,new DataView(b.buffer,b.byteOffset,b.byteLength)]);
    this.r=new Uint32Array(16);
    this.cache=new Map();
    this.total=0;
    this.hooks=new Map();
  }
  map(addr) {
    if(addr>=0 && addr<this.mem.byteLength)return [this.mem,addr];
    for(const [start,rom] of this.rom)
      if(addr>=start && addr<start+rom.byteLength)return [rom,addr-start];
    throw Error('Unmapped memory 0x'+addr.toString(16));
  }
  read(addr,size=4){
    const [v,i]=this.map(addr);
    return size===4?v.getUint32(i,true):size===2?v.getUint16(i,true):v.getUint8(i);
  }
  write(addr,x,size=4) {
    if(size===4)this.mem.setUint32(addr,x,true);
    else if(size===2)this.mem.setUint16(addr,x,true);
    else this.mem.setUint8(addr,x);
  }
  instruction(pc){
    if(pc<APP || pc%2)throw Error('Invalid instruction pointer');
    if(!this.cache.has(pc))this.cache.set(pc,decode(...this.map(pc)));
    return this.cache.get(pc);
  }
  start(pc,args=[]) {
    this.r.fill(0); this.r.set(args);
    this.sp=0x2f000; this.link=0; this.pc=pc; this.branch=null; this.parallel=null;
  }
  run(stops=[],budget=2048) {
    for(let cycles=0;cycles<budget;cycles++){
      if(!this.pc||stops.includes(this.pc))return this.pc;
      this.total++;
      if(this.hooks.has(this.pc)){
        const pause=this.hooks.get(this.pc)(this);
        this.pc=this.link;
        if(pause)return this.pc;
      }else this.step();
    }
    throw Error('Firmware exceeded the instruction limit');
  }
  step(){
    const pc=this.pc,{id,f,size}=this.instruction(pc);
    const {r,s,t,d,a,b,n,i,x,y,l}=f, R=this.r, old=this.parallel??R;
    this.parallel=id.endsWith('.p')?R.slice():null;
    this.pc+=size;
    const op=id.replace(/\.p$/,'');
    if(this.branch && --this.branch.left===0) {
      this.pc=this.branch.end; this.branch=null;
    }
    if(op==='nop')return;
    if(op==='rts'){this.pc=this.link;return;}
    if(op.startsWith('li.') && ['li.u8','li.s16','li.u32','li.neg5'].includes(op)){R[r]=n;return;}
    if(op==='mov.rr'){R[x]=old[y];return;}
    if(op.startsWith('goto.')||op.startsWith('call.')){
      if(op.startsWith('call.'))this.link=this.pc;
      this.pc=op.endsWith('.r')?old[x]:pc+size+n;
      return;
    }
    const br=/^b(eq|ne|gts?|ges?|lts?|les?)(z|\.rr|\.ri)(\.l)?$/.exec(op);
    if(br){
      if(compare(br[1],old[r],br[2]==='z'?0:br[2]==='.ri'?i:old[s]))this.pc=pc+size+n;
      return;
    }
    if(op.startsWith('if.')||op.startsWith('ifs.')){
      const [kind,cond,mode]=op.split('.');
      const pass=compare(cond+(kind==='ifs'?'s':''),old[r],mode==='rr'?old[s]:n);
      let end=this.pc;
      for(let j=0;j<t+f.e;j++){
        if(j===t&&!pass)this.pc=end;
        end+=this.instruction(end).size;
      }
      if(pass && f.e)this.branch={left:t,end};
      if(!pass&&!f.e)this.pc=end;
      return;
    }
    if(op==='push.rets_rl'||op==='push.rets'){
      this.write(this.sp-=4,this.link);
      for(let k=l;k>=4;k--)this.write(this.sp-=4,old[k]);
      return;
    }
    if(['pop.pc_rl','pop.rets_rl','pop.pc','pop.rets'].includes(op)){
      for(let k=4;k<=l;k++){R[k]=this.read(this.sp);this.sp+=4;}
      const addr=this.read(this.sp);this.sp+=4;
      if(op.startsWith('pop.pc'))this.pc=addr;else this.link=addr;
      return;
    }
    if(op.startsWith('ld.')||op.startsWith('st.')){
      const [dir,type,mode]=op.split('.'), load=dir==='ld';
      const width={bu:1,bs:1,b:1,hu:2,hs:2,h:2,w:4}[type];
      let addr,reg;
      if(!width)throw Error('Unsupported '+op);
      if(mode==='sp'){addr=this.sp+n;reg=r;}
      else if(mode==='idx'||mode==='idxs'){
        addr=old[load?s:r]+old[load?t:s]*(mode==='idxs'?width:1);
        reg=load?r:t;
      }else if(!mode ||mode==='l'){
        addr=old[b??(load?s:r)]+n;reg=d??(load?r:s);
      }else throw Error('Unsupported '+op);
      if(load){
        const val=this.read(addr>>>0,width),bits=32-width*8;
        R[reg]=type.endsWith('s')?(val<<bits)>>bits:val;
      }else this.write(addr>>>0,old[reg],width);
      return;
    }
    switch(op){
      case 'add.rr': R[d]=old[d]+old[s];break;
      case 'add.rrr': R[d]=old[a]+old[b];break;
      case 'sub.rrr': R[d]=old[a]-old[b];break;
      case 'add.rri':case 'add.s14.rri': R[d??r]=old[s]+n;break;
      case 'add.ri.u5':case 'add.ri.neg7': R[r]=old[r]+n;break;
      case 'add.sp_i':case 'add.sp_i.l':this.sp+=n;break;
      case 'add.r_sp_i':case 'add.r_sp_i.l':R[r]=this.sp+n;break;
      default:throw Error('Unsupported Pi32 instruction '+op+' at '+pc.toString(16));
    }
  }
}
