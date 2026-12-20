import test from 'node:test';
import assert from 'node:assert/strict';
import { SETTINGS, readSetting, writeSetting } from '../dist/settings.mjs';

const find = id => SETTINGS.find(s => s.id === id);
const image = () => new Uint8Array(0x3148).fill(0xff);

test('decodes known TD-H9 radio and APRS settings', () => {
  const bytes = image();
  bytes[0x0ca9] = 0x44;
  bytes[0x0cb1] = 3;
  bytes[0x306e] = 1;
  bytes.set([78,48,67,65,76,76], 0x3085);
  bytes[0x30f8] = 60; bytes[0x30f9] = 0;
  assert.equal(readSetting(bytes, find('scanMode')), '1');
  assert.equal(readSetting(bytes, find('beep')), '1');
  assert.equal(readSetting(bytes, find('squelch')), '3');
  assert.equal(readSetting(bytes, find('gnssOn')), '1');
  assert.equal(readSetting(bytes, find('call')), 'N0CALL');
  assert.equal(readSetting(bytes, find('beaconInterval')), '60');
});

test('setting edits change only mapped bytes and preserve neighboring bit fields', () => {
  const original = image();
  original[0x0ca9] = 0x44;
  const changed = writeSetting(original, find('beep'), '0');
  assert.equal(changed[0x0ca9], 0x40);
  assert.equal(readSetting(changed, find('scanMode')), '1');
  assert.equal(original[0x0ca9], 0x44);
  assert.deepEqual(changed.slice(0x0ca8, 0x0ca9), original.slice(0x0ca8, 0x0ca9));
});

test('Dual Watch uses the native TDR bit and preserves both VFO fields', () => {
  const bytes = image();
  const dualWatch = find('dualWatchEnabled');
  bytes[0x0caa] = 0x40; // The legacy bit is set but stock Dual Watch is off.
  bytes[0x0cab] = 0x92;
  assert.equal(readSetting(bytes, dualWatch), '0');
  const enabled = writeSetting(bytes, dualWatch, '1');
  assert.equal(enabled[0x0cab], 0x96);
  assert.equal(enabled[0x0caa], 0x40);
  assert.equal(readSetting(enabled, dualWatch), '1');
  assert.deepEqual(writeSetting(enabled, dualWatch, '0'), bytes);
});

test('unchanged text retains original padding and unknown values', () => {
  const original = image();
  original.set([65,66,0,0xff,0xff,0xff], 0x3085);
  assert.deepEqual(writeSetting(original, find('call'), readSetting(original, find('call'))), original);
  assert.deepEqual(writeSetting(original, find('symbolTable'), readSetting(original, find('symbolTable'))), original);
});

test('uninitialized Morse bytes are preserved and editing them is blocked', () => {
  const original = image();
  assert.equal(readSetting(original, find('morseOn')), '0');
  assert.deepEqual(writeSetting(original, find('morseOn'), '0'), original);
  const initialized = writeSetting(original, find('morseOn'), '1');
  assert.equal(initialized[0x302a], 0x25);
  assert.equal(initialized[0x302b], 0xff);
  original[0x302a] = 0x25;
  assert.equal(readSetting(original, find('morseOn')), '1');
  assert.equal(readSetting(original, find('morseSpeed')), '2');
  assert.equal(readSetting(original, find('morseTone')), '2');
  assert.equal(readSetting(original, find('morseKey')), 'Uninitialized');
  assert.throws(() => writeSetting(original, find('morseKey'), '0'), /uninitialized/i);
});

test('APRS interval, callsign, and options validate before editing', () => {
  const original = image();
  const interval = writeSetting(original, find('beaconInterval'), '3600');
  assert.equal(interval[0x30f8], 0x10);
  assert.equal(interval[0x30f9], 0x0e);
  const call = writeSetting(original, find('call'), 'N0CALL');
  assert.equal(readSetting(call, find('call')), 'N0CALL');
  assert.throws(() => writeSetting(original, find('beaconInterval'), '0'), /expected/);
  assert.throws(() => writeSetting(original, find('call'), 'TOOLONG'), /ASCII/);
  assert.throws(() => writeSetting(original, find('ssid'), '17'), /listed/);
});

test('Start Scan round-trips for each PF gesture in its own clone-image byte', () => {
  const offsets = { pf1Short: 0xc99, pf2Short: 0xc9a, pf1Long: 0xc9c, pf2Long: 0xc9d };
  for (const [id, offset] of Object.entries(offsets)) {
    const setting = find(id);
    const original = image();
    const expected = original.slice();
    expected[offset] = 9;
    assert.deepEqual(setting.options.find(([, label]) => label === 'Start Scan'), [9, 'Start Scan', 'Toolbox RC14+']);
    const changed = writeSetting(original, setting, '9');
    assert.deepEqual(changed, expected);
    assert.equal(readSetting(changed, setting), '9');
  }
  for (const id of ['topShort', 'topLong']) {
    assert.throws(() => writeSetting(image(), find(id), '9'), /listed/);
  }
});

test('band limits preserve packed tenths and reject invalid edits', () => {
  const bytes = image();
  bytes.set([0x13,0x60,0x17,0x40,0x40,0,0x52,0], 0xcc8);
  const low = find('uhfLow');
  assert.deepEqual(['vhfLow','vhfHigh','uhfLow','uhfHigh'].map(id => readSetting(bytes, find(id))), ['136','174','400','520']);
  const changed = writeSetting(bytes, low, '350.1');
  assert.equal(readSetting(changed, low), '350.1');
  assert.deepEqual([...changed.slice(0xccc, 0xcce)], [0x35,0x01]);
  assert.deepEqual(writeSetting(changed, low, '400'), bytes);
  for (const value of ['','17.9','350.01','520','550','1e2'])
    assert.throws(() => writeSetting(bytes, low, value));
  assert.throws(() => writeSetting(bytes, find('uhfHigh'), '600.1'));
  const erased = image();
  assert.equal(readSetting(erased, low), '400');
  assert.deepEqual(writeSetting(erased, low, '400.0'), erased);
});

test('TX switches preserve Roger beep and each other, including erased defaults', () => {
  const bytes = image();
  for (const [id,mask] of [['tx200',16],['tx350',8],['tx500',4]]) {
    assert.equal(readSetting(bytes, find(id)), '0');
    assert.equal(writeSetting(bytes, find(id), '1')[0xcb3], 0x23 | mask);
    const original = image();
    original[0xcb3] = 0xab;
    const changed = writeSetting(original, find(id), id === 'tx350' ? '0' : '1');
    assert.equal(changed[0xcb3], 0xab ^ mask);
    assert.equal(readSetting(changed, find('roger')), '2');
  }
  assert.equal(writeSetting(bytes, find('roger'), '1')[0xcb3], 0x63);
});

test('Work Mode matches stock .38 and preserves the source identity and neighboring settings', () => {
  const mode = find('workMode');
  const bytes = image();
  bytes[7] = 0x48;
  bytes[0xca8] = 0xd2;
  assert.equal(readSetting(bytes, mode), '2');
  for (const [label, expected] of [['HAM',0xd2], ['Normal',0xc2], ['GMRS',0xca]]) {
    const [value] = mode.options.find(([, name]) => name === label);
    const next = writeSetting(bytes, mode, String(value));
    const reference = bytes.slice();
    reference[0xca8] = expected;
    assert.deepEqual(next, reference);
    assert.equal(readSetting(next, mode), String(value));
  }
  assert.throws(() => writeSetting(bytes, mode, '3'), /listed value/);
});
