import test from 'node:test';
import assert from 'node:assert/strict';
import { exportPortable, importPortable, planRadioCopy } from '../dist/portable.mjs';
import { readSetting, SETTINGS } from '../dist/settings.mjs';
import { readChannel, writeChannel } from '../dist/channel.mjs';

const setting = id => SETTINGS.find(s => s.id === id);
function image() {
  const bytes = new Uint8Array(0x3148).fill(0xff);
  bytes.set([0x54,0x44,0x48,0x39,0xff,0xff,0xff,0x4e]);
  bytes[0x0cb1] = 3;
  bytes[0x306e] = 1;
  bytes[0x302a] = 0x25;
  return bytes;
}

test('configuration JSON omits raw blocks and imports onto a loaded image', () => {
  const original = image();
  original[0x311a] = 0x43; // undocumented byte
  const json = JSON.parse(JSON.stringify(exportPortable(original), null, 2));
  const result = importPortable(json, original);
  assert.equal(json.formatVersion, 2);
  assert.equal(json.kind, 'configuration');
  assert.equal(Object.hasOwn(json, 'memoryBlocks'), false);
  assert.equal(Object.hasOwn(json, 'identityHex'), false);
  assert.deepEqual(result.original, original);
  assert.deepEqual(result.edited, original);
  assert.equal(json.settings['SMS & Morse'].morseTone, '700 Hz');
  assert.equal(json.settings['SMS & Morse'].morseKey, 'Uninitialized');
  assert.throws(() => importPortable(json), /Read the destination radio/);
});

test('lossless archive JSON round-trips every original byte', () => {
  const original = image();
  original[0x311a] = 0x43;
  const json = exportPortable(original, original, {archive:true});
  const result = importPortable(json);
  assert.equal(json.formatVersion, 1);
  assert.equal(json.memoryBlocks.length, 394);
  assert.deepEqual(result.original, original);
  assert.deepEqual(result.edited, original);
});

test('legacy Dual Watch JSON preserves original bytes and current exports use the corrected field', () => {
  const original = image();
  original[0x0cab] &= ~0x04;
  const archive = exportPortable(original, original, {archive:true});
  assert.equal(archive.settings.Radio.dualWatchEnabled, 'Off');
  delete archive.settings.Radio.dualWatchEnabled;
  archive.settings.Radio.dualWatch = 'On';
  assert.deepEqual(importPortable(archive).edited, original);
  archive.settings.Radio.dualWatchEnabled = 'On';
  assert.equal(importPortable(archive).edited[0x0cab], original[0x0cab] | 0x04);
});

test('readable JSON setting edits overlay the original image', () => {
  const original = image();
  const json = exportPortable(original);
  json.settings.Radio.squelch = '5';
  json.settings['APRS beacon'].beaconInterval = 90;
  const result = importPortable(json, original);
  assert.deepEqual(result.original, original);
  assert.equal(readSetting(result.edited, setting('squelch')), '5');
  assert.equal(readSetting(result.edited, setting('beaconInterval')), '90');
  assert.equal(result.edited[0x302a], 0x25);
});

test('unknown source settings do not overwrite known destination values', () => {
  const source = image();
  source[0x1f31] = 0xff;
  const destination = image();
  destination[0x1f31] = 1;
  const json = exportPortable(source);
  assert.equal(json.settings['Display & buttons'].display, 'Unknown (255)');
  assert.equal(importPortable(json, destination).edited[0x1f31], 1);
});

test('channel edits and explicit clears survive JSON export/import', () => {
  const original = image();
  const form = {
    name:'CALL', rx:'146.52000', tx:'146.52000', mode:'FM', power:2,
    offsetDirection:0, pttId:0, scramble:0, used:true, scan:true,
    busyLock:false, hopping:false,
    rxTone:{type:'off',value:'',polarity:'N'}, txTone:{type:'off',value:'',polarity:'N'},
  };
  const populated = writeChannel(original, 1, form);
  const edited = writeChannel(populated, 1, {...form, name:'CALL2'});
  const json = exportPortable(populated, edited);
  assert.equal(readChannel(importPortable(json, populated).edited, 1).name, 'CALL2');
  json.channels = [{n:1,clear:true}];
  const cleared = importPortable(json, populated);
  assert.equal(readChannel(cleared.edited, 1).valid, false);
  assert.deepEqual(cleared.original, populated);
});

test('malformed or incomplete JSON is rejected', () => {
  const json = exportPortable(image());
  const archive = exportPortable(image(),image(),{archive:true});
  assert.throws(() => importPortable({...json,formatVersion:3},image()), /Unsupported/);
  assert.throws(() => importPortable({...archive,memoryBlocks:[]}), /every 32-byte/);
  assert.throws(() => importPortable({...archive,memoryBlocks:[...archive.memoryBlocks.slice(0,1),'zz'.repeat(32),...archive.memoryBlocks.slice(2)]}), /hex/);
});

test('portable JSON preserves the working long label and archive baseline separately from the image', () => {
  const tone = {type:'off', value:'', polarity:'N'};
  const original = writeChannel(image(), 199, {
    name:'SHORT', rx:'146.52000', tx:'', mode:'FM', power:1, offsetDirection:0,
    pttId:0, scramble:0, used:true, scan:false, busyLock:false, hopping:false, rxTone:tone, txTone:tone,
  });
  const before = new Map([[199, 'Old name']]);
  const after = new Map([[199, 'North County Repeater']]);
  const archive = exportPortable(original, original, {archive:true, longNames:after, baseLongNames:before});
  const restored = importPortable(archive);
  assert.deepEqual(restored.original, original);
  assert.deepEqual(restored.edited, original);
  assert.deepEqual(restored.baselineLongNames, before);
  assert.deepEqual(restored.longNames, after);
  assert.equal(readChannel(restored.edited, 199).name, 'SHORT');

  const cleared = exportPortable(original, original, {longNames:new Map([[199, '']])});
  assert.equal(importPortable(cleared, original, before).longNames.get(199), '');
  assert.equal(importPortable(exportPortable(original), original, before).longNames.get(199), 'Old name');
  assert.throws(() => importPortable({...archive, originalLongNames:[...archive.originalLongNames, ...archive.originalLongNames]}), /duplicate original/);
});

test('band settings import checks final pairs and supports older configurations', () => {
  const original = image();
  original[0xcb3] = 0x08;
  const json = exportPortable(original);
  const bands = json.settings['Band limits & TX'];
  assert.deepEqual(bands, {workMode:'Unknown (3)', vhfLow:136, vhfHigh:174, uhfLow:400, uhfHigh:520, tx200:'Off', tx350:'On', tx500:'Off'});
  Object.assign(bands, {uhfLow:530.5, uhfHigh:590, tx500:'On'});
  const expected = original.slice();
  expected.set([0x53,0x05,0x59,0], 0xccc);
  expected[0xcb3] = 0x0c;
  assert.deepEqual(importPortable(json, original).edited, expected);
  bands.uhfHigh = 530;
  assert.throws(() => importPortable(json, original), /below/);
  delete json.settings['Band limits & TX'];
  assert.deepEqual(importPortable(json, original).edited, original);
});

test('saved Work Mode can change without relabeling a HAM backup or modifying channels', () => {
  const bytes = image();
  bytes[7] = 0x48;
  bytes[0xca8] = 0xd2;
  const json = exportPortable(bytes);
  const group = json.settings['Band limits & TX'];
  assert.equal(group.workMode, 'HAM');
  group.workMode = 'Normal';
  const expected = bytes.slice();
  expected[0xca8] = 0xc2;
  assert.deepEqual(importPortable(json, bytes).edited, expected);
  delete group.workMode;
  assert.deepEqual(importPortable(json, bytes).edited, bytes);
});

test('copy replays archive edits on the source and transfers only recognized data to a second H9', () => {
  const off = {type:'off',value:'',polarity:'N'};
  const channel = {name:'SRC',rx:'462.56250',tx:'462.56250',mode:'NFM',power:0,
    offsetDirection:0,pttId:0,scramble:0,used:true,scan:true,rxTone:off,txTone:off};
  const source = writeChannel(image(),1,channel);
  const edited = writeChannel(source,1,{...channel,name:'EDITED'});
  edited[0xcb1] = 7;
  edited[0xca8] = 0x10;
  edited[0xcb3] = 0x10;
  edited[0x311a] = 42;
  const dest = writeChannel(image(),2,channel);
  dest[0xca8] = 0;
  dest[0xcb3] = 0;
  const names = new Map([[1,'Edited long name']]);
  const archive = exportPortable(source,edited,{archive:true,longNames:names});
  const copied = planRadioCopy(archive,dest,new Map([[2,'Old name']]));
  assert.equal(copied.full,true);
  assert.equal(copied.removed,1);
  assert.equal(readChannel(copied.edited,1).name,'EDITED');
  assert.equal(readChannel(copied.edited,2).valid,false);
  assert.equal(copied.longNames.get(1),'Edited long name');
  assert.equal(copied.longNames.get(2),'');
  assert.equal(copied.edited[0xcb1],7);
  assert.equal(copied.edited[0xca8] & 0x18,0);
  assert.equal(copied.edited[0xcb3] & 0x1c,0x10);
  assert.equal(copied.edited[0x311a],dest[0x311a]);
  assert.deepEqual(copied.original,dest);
  const config = exportPortable(source,edited,{longNames:names});
  const merged = planRadioCopy(config,dest);
  assert.equal(merged.full,false);
  assert.equal(merged.removed,0);
  assert.equal(merged.omittedNames,1);
  assert.equal(merged.longNames.size,0);
  assert.equal(readChannel(merged.edited,2).valid,true);
  assert.throws(()=>planRadioCopy({...config,model:'TD-H3'},dest), /Unsupported/);
  assert.throws(()=>planRadioCopy({...archive,mode:'GMRS'},dest), /does not match/);
  assert.throws(()=>planRadioCopy({...config,mode:'invalid'},dest), /Choose an H9/);
});

test('malformed source frequencies cannot remove or silence destination channels', () => {
  for (const field of [0,4]) {
    const src = image();
    src.set([0,0x20,0x65,0x14],8+16);
    src[8+16+field] = 0xfa;
    assert.throws(() => planRadioCopy(src,image()), /frequency in source channel 1/);
  }
});

test('unavailable Morse fields do not block a copy or initialize unsupported options', () => {
  const dest = image();
  dest[0x302a] = 0xff;
  const src = image();
  src[0x302a] = 0x24;
  src[0x302b] = 0;
  src[0xcb1] = 4;
  const {edited,skipped} = planRadioCopy(src,dest);
  assert.equal(edited[0x302a],0xff);
  assert.equal(edited[0x302b],0xff);
  assert.equal(edited[0xcb1],4);
  assert.ok(skipped.includes('Morse speed'));
});
