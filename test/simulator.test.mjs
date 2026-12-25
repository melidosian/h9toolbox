import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {Radio,gate} from '../dist/simulator/radio.mjs';
import {duration,timeline} from '../dist/simulator/demos.mjs';
import {openSpeech} from '../dist/simulator/speech.mjs';
import {VoicePath} from '../dist/simulator/audio.mjs';
import {loadFirmware,rawKeys} from '../dist/simulator/firmware.mjs';
import {APP,Pi32} from '../dist/simulator/cpu.mjs';
import {draw} from '../dist/simulator/lcd.mjs';

const stock=new URL('../firmware-research/setup/stock/TD-H9-V1.0.38.fw',import.meta.url);
const rc=new URL('../firmware-research/module-loader/releases/0.1.12-rc.2/h9-toolbox-firmware-v0.1.12-rc.2.fw',import.meta.url);
const offline=new URL('../firmware-research/module-loader/build/v0.2.0-41-speech/h9-toolbox-0.2.0-41-OFFLINE.fw',import.meta.url);
const screen={style:{},getContext(){return {fillRect(x,y,w,h){
  assert.ok(x>=0&&x+w<=160&&y>=0&&y+h<=128,'LCD bounds');
}}}};
for(const [name,url] of [['Built in',null],['Stock 1.0.38',stock],['Toolbox 0.1.12-rc.2',rc],['Toolbox 0.2.0',offline]]){
  test(name+' guided demo, keypad and takeover',{skip:!!url&&!existsSync(url)},()=>{
    const fw=url?loadFirmware(readFileSync(url)):null;
    const r=new Radio(fw);
    if(fw){
      assert.equal(fw.label,name);
      assert.equal(fw.quick,url!==stock);
      for(const code of Object.values(rawKeys)){
        assert.equal(fw.scan(code).code,code);
        assert.equal(fw.scan(code,true).event,fw.events[code][1]);
      }
      assert.equal(fw.tune(610e6),false);
      r.mode=1;assert.equal(fw.permit(462562500,r),false);
      r.mode=2;assert.equal(fw.permit(462562500,r),true);
      r.mode=0;r.limits[3]=450;assert.equal(fw.permit(462562500,r),false);
      r.limits[3]=520;assert.equal(fw.permit(462562500,r),true);
    }
    let last=0;
    for(const [at,key,held] of timeline){
      assert.ok(at>=last&&at<duration);last=at;
      if(key==='chapter')continue;
      if(key==='release'){assert.ok(r.tx);r.release()}
      else if(key==='receive'){r.source.active=true;assert.ok(r.receive.audible)}
      else if(key==='stop')r.source.active=false;
      else r.press(key,held);
      if(key==='top')assert.equal(r.page,'status');
      draw(screen,r);
    }
    assert.equal(r.tx,false);assert.equal(r.source.active,false);
    assert.equal(r.page,'home');assert.equal(r.side,0);assert.equal(r.sql,4);
    assert.equal(r.vfo[1].hz,446125000);
    r.press('up');assert.equal(r.ch.num,13);
    r.press('back',true);assert.equal(r.page,r.quick?'quick':'home');
  });
}
test('cancel, commit, power, TX inhibit and watch the other side',()=>{
  const r=new Radio();
  for(const k of ['menu','menu','menu','menu','up','back'])r.press(k);
  assert.equal(r.sql,3);
  for(const k of ['menu','up','menu','back','back','back'])r.press(k);
  assert.equal(r.sql,4);
  r.source.active=true;r.ch.busy=1;r.press('ptt');
  assert.equal(r.tx,false);assert.equal(r.notice,'Cancelled');
  r.source.hz=r.line(1).hz;assert.equal(r.receive.side,1);
  r.press('ptt');assert.equal(r.tx,true);assert.equal(r.receive.audible,false);
  r.press('power');assert.equal(r.tx,false);assert.equal(r.status,'OFF');
});
test('incoming tone and level are independent of TX tone',()=>{
  const r=new Radio();r.ch.rxTone=6;r.ch.txTone=7;
  const source={active:true,hz:r.ch.hz,dbm:-90,tone:7};
  assert.equal(gate(r.ch,source,3).reason,'RX tone mismatch');
  source.tone=6;assert.ok(gate(r.ch,source,3).audible);
  source.dbm=-120;assert.equal(gate(r.ch,source,3).reason,'Squelch closed');
  assert.ok(gate(r.ch,source,3,true).audible);
});
test('invalid packages, ROM writes and instruction budget',()=>{
  assert.throws(()=>loadFirmware(new Uint8Array(1000)));
  if(existsSync(stock)){
    const data=readFileSync(stock);data[5000]^=1;
    assert.throws(()=>loadFirmware(data));
  }
  const cpu=new Pi32(new Uint8Array(32));cpu.start(APP);
  assert.throws(()=>cpu.write(APP,1),RangeError);
  assert.throws(()=>cpu.run([],3),/instruction limit/);
});
test('FM baseband stays silent without input, limits and recovers recorded speech',async()=>{
  const speak=await openSpeech(...['speech.wasm','voice.dir','voice.h9say'].map(
    name=>readFileSync(new URL('../dist/simulator/'+name,import.meta.url))));
  const input=Float32Array.from(speak('Prompt volume').subarray(0,16384),v=>v/32768);
  for(const width of [0,1]){
    const path=new VoicePath(48000),out=new Float32Array(input.length);
    path.process(out,out,width,1);assert.ok(out.every(x=>!x));
    path.process(input,out,width,2);
    assert.ok(out.every(x=>Number.isFinite(x)&&Math.abs(x)<=1));
    assert.ok(out.some(x=>Math.abs(x)>.005));
  }
});
