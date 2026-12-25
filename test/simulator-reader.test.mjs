import test from 'node:test';
import assert from 'node:assert/strict';
import {Radio} from '../dist/simulator/radio.mjs';
import {holds,describe} from '../dist/simulator/reader.mjs';
const input=(r,...seq)=>seq.forEach(key=>r.press(key));

test('Controls exposes every simulated long press',()=>{
  assert.deepEqual(holds.map(([k])=>k).sort(),['7','back','hash','pf1','pf2','star','top']);
});
test('VoiceOver display is independent of firmware prompt settings and follows edits',()=>{
  const r=new Radio();
  assert.match(describe(r),/Side A.*Channel 12, Cross Mountain.*145 point 4 7 0 megahertz/);
  input(r,'menu','menu','menu');
  assert.match(describe(r),/^Squelch. 3. GENERAL. 1 of/);
  input(r,'menu');
  assert.match(describe(r),/^Editing Squelch. 3.*Menu saves, Back cancels/);
  input(r,'up','back');
  assert.match(describe(r),/^CANCELLED. Squelch. 3/);
  input(r,'menu','up','menu');
  assert.match(describe(r),/^SAVED. Squelch. 4/);
  assert.equal(r.voice,0);
  input(r,'back','back','up','menu');
  assert.match(describe(r),/Voice guidance. Off.*Accessibility. 1 of 7/);
});
test('screen reader follows channel numbers, VFO input, signal gate and power',()=>{
  const r=new Radio();
  input(r,'menu','down','menu');
  assert.match(describe(r),/Channel 1 of 199. Empty/);
  input(r,'1','2');
  assert.match(describe(r),/Channel 12 of 199. Cross Mountain/);
  input(r,'menu','menu');
  assert.match(describe(r),/Editing RX.*145.470.*Channel 12/);
  input(r,'power');
  assert.equal(describe(r),'Power off');
  input(r,'power','ab','4','4','6');
  assert.match(describe(r),/Frequency entry, 4 4 6/);
  input(r,'1','2','5','menu');
  assert.match(describe(r),/Side B. V F O. 446 point 1 2 5/);
  r.source.active=true;
  r.source.dbm=-120;
  assert.match(describe(r),/Squelch closed/);
  r.source.dbm=-75;
  assert.match(describe(r),/Receiving/);
  assert.match(describe(r,'',true),/Battery 78 percent.*Dual watch on.*Side A/);
});
