import {Pi32, APP} from './cpu.mjs';
import {decodePackage,decodeH9Application} from '../firmware-update/firmware.mjs';

// Nominal voltages at the centers of the two keypad ladder windows.
const ladder=[[12,3,4,5,19,6,7,8,2,16],[21,18,13,14,15,9,10,11,20,17]];
const voltage=[10,122,226,300,420,540,620,724,836,930];
const layouts={
  '1.0.38':{scan:0x514ac,adc:0x4eb74,tx:0x5acac,accept:0x5ad6a,reject:0x5ad8a,vfo:0x7deda,mode:4300,flags:4364,ver:0xb18bb},
  '1.0.41':{scan:0x51484,adc:0x4eb62,tx:0x5ac92,accept:0x5ad50,reject:0x5ad70,vfo:0x7dba2,mode:4296,flags:4360,ver:0xb189f}
};
export const rawKeys = {menu:12,up:13,down:14,back:15,vm:16,bt:17,ab:18,star:19,hash:20,top:21,
  ...Object.fromEntries(Array.from({length:10},(_,i)=>[i,i+2]))};
function ascii(bytes,pos,len){return new TextDecoder().decode(bytes.subarray(pos,pos+len));}
export function loadFirmware(bytes){
  if(bytes.length>16*1024*1024)throw Error('Select a TD-H9 main .fw file under 16 MB.');
  const image=decodePackage(Uint8Array.from(bytes));
  const app=decodeH9Application(image)?.subarray(256);
  if(!app)throw Error('This package does not identify as a TD-H9.');
  const version=Object.keys(layouts).find(v=>ascii(app,layouts[v].ver,7)==='V'+v);
  if(!version)throw Error('This simulator supports the 1.0.38 and 1.0.41 application layouts.');
  const layout=layouts[version];
  const cpu=new Pi32(app);
  const events={};
  for(let i=0;i<21;i++){
    const at=0xaf050+24*i;
    events[app[at]]=[app[at+8],app[at+9]];
  }
  let api=0,label='Stock '+version;
  for(let i=0xa7700;i<0xa8000;i+=2){
    if(ascii(app,i,4)==='H9AP' && cpu.read(APP+i+12)===0x29f00 && cpu.read(APP+i+16)===8192){
      api=app[i+4];
      const [patch,minor,major,rc]=app.slice(i+24,i+28);
      label='Toolbox '+[major,minor,patch].join('.')+(rc?'-rc.'+rc:'');
      break;
    }
  }
  const quick=(app[version==='1.0.38'?0x818f0:0x815a4]===0xc1);
  const fw={
    cpu,label,version,api,quick,events,
    scan(raw,held=false){
      let adc=[1023,1023];
      for(let k=0;k<2;k++)if(ladder[k].includes(raw))adc[k]=voltage[ladder[k].indexOf(raw)];
      cpu.hooks.set(APP+layout.adc,({r})=>{r[0]=adc[r[0]===13?0:1]});
      cpu.start(APP+layout.scan);
      cpu.run();
      const code=cpu.read(0xc3af,1);
      return {code,event:events[code]?.[held?1:0]||0,adc};
    },
    tune(hz){
      const pc=APP+layout.vfo;
      cpu.start(pc,[hz/10,0,0,hz/10-1800000,58200000]);
      return cpu.run([pc+4,pc+48])===pc+4;
    },
    permit(hz,settings){
      const base=0x11ad0;
      cpu.start(APP+layout.tx);
      cpu.r[9]=base;cpu.r[5]=hz/10;
      cpu.write(base+layout.mode,settings.mode,1);
      for(let k=0;k<3;k++)cpu.write(base+layout.flags+k,+settings.extra[k],1);
      // VHF and UHF bounds in the working radio state, in 10 Hz units.
      [settings.limits[2],settings.limits[3],settings.limits[0],settings.limits[1]]
        .forEach((mhz,i)=>cpu.write(0xc0f0+40+4*i,Math.round(mhz*100000)));
      const end=cpu.run([APP+layout.accept,APP+layout.reject]);
      return end===APP+layout.accept;
    }
  };
  for(const raw of Object.values(rawKeys)){
    if(fw.scan(raw).code!==raw||!events[raw])throw Error('Unsupported H9 keypad mapping.');
  }
  if(fw.scan(0).code!==0 || !fw.tune(145470000) || fw.tune(610000000))throw Error('Incompatible VFO routine.');
  const defaults={mode:0,extra:[false,false,false],limits:[136,174,400,520]};
  if(!fw.permit(145470000,defaults)||!fw.permit(446000000,defaults)||fw.permit(120000000,defaults))
    throw Error('Incompatible TX routine.');
  return fw;
}
