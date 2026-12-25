import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {exportPortable} from '../dist/portable.mjs';
import {readChannel, writeChannel} from '../dist/channel.mjs';

const page = new URL('../dist/programmer/index.html', import.meta.url);
const markup = await readFile(page, 'utf8');
const entry = new URL(markup.match(/<script type="module" src="([^"]*app\.js[^"]*)"/)[1], page);
const source = (await readFile(entry, 'utf8')).replace(/from '(\.\/[^']+)'/g, (_, path) =>
  `from '${new URL(path, entry).href}'`);

function newElement() {
  return {
    value: '', checked: false, hidden: false, disabled: false, dataset: {}, style: {},
    children: [], options: [], handlers: {}, classList: {toggle() {}},
    append(...nodes) { this.children.push(...nodes); },
    prepend(node) { this.children.unshift(node); },
    replaceChildren(...nodes) { this.children = nodes; },
    add(option) { this.options.push(option); },
    addEventListener(type, handler) { this.handlers[type] = handler; },
    focus() {},
    showModal() {
      this.open = true;
      this.shown = (this.shown || 0) + 1;
      queueMicrotask(() => this.close(this.choice));
    },
    close(value) {
      this.open = false;
      if (value !== undefined) this.returnValue = value;
      this.handlers.close();
    },
    remove() {}, scrollIntoView() {}, setAttribute() {}, querySelector() { return newElement(); }, querySelectorAll() { return []; },
  };
}
async function openProgrammer() {
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, newElement());
    return elements.get(id);
  };
  // Load the actual programmer module and run its registered user-facing
  // handlers; substitute only the hardware handshake and block transport.
  const mock = `
    export function useMockRadio(image, {
      usb = false, usbWrite = false, names = null, logo = Boolean(names),
      capabilities = [],
    } = {}) {
      let writeCount = 0, probeCount = 0, enterCount = 0;
      usbSession = usb ? {name: 'Mock USB-C'} : null;
      device = usb ? null : {name: 'Mock Bluetooth', gatt: {connected: true}};
      writeChar = notifyChar = usb ? null : {};
      enterProgramming = async () => { enterCount++; return image.slice(0, 8); };
      exitProgramming = async () => {};
      probeToolbox = async () => ({status: logo ? {} : null});
      labelRadio.readBlock = async address => {
        if (address !== 0x3f00) throw new Error('Unexpected capability address');
        const reply = capabilities[probeCount++] ?? (names || usbWrite ? (usbWrite ? 'write' : 'read-only') : 'unrecognized');
        if (reply instanceof Error) throw reply;
        const bytes = new Uint8Array(32);
        if (reply === 'write' || reply === 'read-only') bytes.set([0x48, 0x39, 0x4c, 0x4e, 1, 0, 0, Number(reply === 'write')]);
        return bytes;
      };
      fastImage = async () => image.slice();
      readChannelLongNames = async () => names;
      readBlock = async address => image.slice(address + 8, address + 40);
      writeBlock = async (address, bytes) => { writeCount++; image.set(bytes, address + 8); };
      refresh();
      return Object.assign(() => writeCount, {probes: () => probeCount, enters: () => enterCount});
    }
    export {startEdit};
    export function stateForTest() {
      return {baseline, originalBackup, edited, baselineLongNames, editedLongNames, changed: changedBlocks(), names: pendingLongNames()};
    }
  `;
  const prior = {};
  for (const [key, value] of Object.entries({
    document: {getElementById: get, createElement: newElement, createDocumentFragment: newElement, addEventListener() {}},
    window: {addEventListener() {}}, location: {href: page.href}, navigator: {bluetooth: {}, serial: {}},
    Option: class {constructor(text, value) { Object.assign(this, {text, value, dataset: {}}); }},
  })) {
    prior[key] = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, {configurable: true, value});
  }
  const cleanup = () => {
    for (const [key, descriptor] of Object.entries(prior)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  };
  try {
    const app = await import(`data:text/javascript;base64,${Buffer.from(source + mock).toString('base64')}#${Math.random()}`);
    const upload = async (source, choice = 'restore') => {
      get('fileChoice').choice = choice === 'escape' ? undefined : choice;
      const file = source instanceof Uint8Array
        ? {name: 'source.img', arrayBuffer: async () => source.slice().buffer}
        : {name: 'source.json', text: async () => JSON.stringify(source)};
      const target = {files: [file], value: file.name};
      await get('openFile').handlers.change({target});
      assert.equal(target.value, '');
    };
    const copy = source => upload(source, 'copy');
    const read = () => get('read').handlers.click();
    const write = () => get('write').handlers.click();
    const confirm = () => { get('riskAcknowledged').checked = true; get('riskAcknowledged').handlers.change(); };
    return {...app, get, upload, copy, read, write, confirm, cleanup};
  } catch (error) { cleanup(); throw error; }
}
function image(mode = 0x48) {
  const bytes = new Uint8Array(0x3140 + 8).fill(0xff);
  bytes.set([0x54, 0x44, 0x48, 0x39, 0xff, 0xff, 0xff, mode]);
  return writeChannel(bytes, 1, {name: 'TEST', rx: '146.52000', tx: '', mode: 'FM', power: 0, scan: true,
    pttId: 0, offsetDirection: 0, scramble: 0, rxTone: {type: 'off'}, txTone: {type: 'off'}});
}

test('raw restore compares uploaded image to radio, keeps radio-only regions and valid-channel long names', async t => {
  const ui = await openProgrammer();
  t.after(ui.cleanup);
  const live = image();
  const imported = live.slice();
  imported[8 + 0x3000] ^= 0x10;
  imported[8 + 0x2000] ^= 0x20;
  await ui.upload(imported);
  assert.equal(ui.get('changeCount').textContent, 'Awaiting radio read');
  assert.equal(ui.get('write').disabled, true);
  const writes = ui.useMockRadio(live, {usb: true, names: new Map([[1, 'Long radio name']])});
  await ui.read();
  const current = ui.stateForTest();
  assert.equal(ui.get('changeCount').textContent, '1 changed block');
  assert.deepEqual(current.changed, [0x3000]);
  assert.deepEqual(current.baseline, live);
  assert.equal(current.edited[8 + 0x2000], live[8 + 0x2000]);
  assert.equal(current.editedLongNames.get(1), 'Long radio name');
  assert.deepEqual(current.names, []);
  assert.match(ui.get('restoreNote').textContent, /Kept 1 block/);
  ui.confirm();
  assert.equal(ui.get('write').disabled, true);
  await ui.write();
  assert.match(ui.get('status').textContent, /USB-C reads only/);
  assert.match(logText(ui), /H9LN reply received, but firmware does not advertise USB-C writes/);
  assert.equal(writes(), 0);
});

test('raw restore refuses a mode mismatch before any write', async t => {
  const ui = await openProgrammer();
  t.after(ui.cleanup);
  const writes = ui.useMockRadio(image(0x47), {usb: true, usbWrite: true});
  await ui.upload(image(0x48));
  assert.match(ui.get('status').textContent, /backup is for TD-H9 HAM mode.*GMRS mode/);
  assert.equal(ui.get('changeCount').textContent, 'Awaiting radio read');
  assert.equal(ui.get('write').disabled, true);
  await ui.write();
  assert.match(ui.get('status').textContent, /compare it with the backup before writing/);
  assert.equal(writes(), 0);
});

test('a new read preserves staged working edits after restore comparison', async t => {
  const ui = await openProgrammer();
  t.after(ui.cleanup);
  const live = image();
  const imported = live.slice();
  imported[8 + 0x3000] ^= 0x10;
  ui.useMockRadio(live, {usb: true});
  await ui.upload(imported);
  assert.equal(ui.get('changeCount').textContent, '1 changed block');
  const anotherRead = live.slice();
  anotherRead[8 + 0x3000] ^= 0x20;
  ui.useMockRadio(anotherRead, {usb: true});
  await ui.read();
  assert.equal(ui.stateForTest().baseline[8 + 0x3000], live[8 + 0x3000]);
  assert.equal(ui.stateForTest().edited[8 + 0x3000], imported[8 + 0x3000]);
  assert.match(ui.get('status').textContent, /working image is still open/);
  assert.equal(ui.get('connectedBackup').hidden, false);
});

test('an ordinary connected backup starts a working image with no staged changes', async t => {
  const ui = await openProgrammer();
  t.after(ui.cleanup);
  ui.useMockRadio(image(), {usb: true, usbWrite: true});
  await ui.read();
  assert.equal(ui.get('changeCount').textContent, 'No changes');
  assert.equal(ui.get('write').disabled, true);
  assert.deepEqual(ui.stateForTest().baseline, ui.stateForTest().edited);
  assert.notEqual(ui.stateForTest().baseline, ui.stateForTest().edited);
});

function logText(ui) {
  return ui.get('log').children.map(line => line.textContent).join('\n');
}

test('USB capabilities are probed independently of the boot-logo service', async t => {
  const ui = await openProgrammer();
  t.after(ui.cleanup);
  const live = image(), imported = live.slice();
  imported[8 + 0x3000] ^= 0x10;
  const radio = ui.useMockRadio(live, {usb: true, logo: false, usbWrite: true});
  await ui.upload(imported);
  ui.confirm();
  assert.equal(radio.probes(), 1);
  assert.equal(ui.get('write').disabled, false);
  assert.match(logText(ui), /H9LN supports writing changed blocks/);
});

test('USB capability transport failure gets one clean-session retry', async t => {
  const ui = await openProgrammer();
  t.after(ui.cleanup);
  const live = image(), imported = live.slice();
  imported[8 + 0x3000] ^= 0x10;
  const radio = ui.useMockRadio(live, {usb: true, logo: false,
    capabilities: [new Error('Radio timed out'), 'write', new Error('Bad clone frame'), 'write']});
  await ui.upload(imported);
  ui.confirm();
  assert.equal(radio.probes(), 2);
  assert.equal(radio.enters(), 2);
  assert.equal(ui.get('write').disabled, false);
  assert.match(logText(ui), /probe .* failed: Radio timed out/);
  assert.match(logText(ui), /retrying once in a clean programming session/);
  await ui.write();
  assert.equal(radio.probes(), 4);
  assert.equal(radio.enters(), 4);
  assert.equal(radio(), 1);
  assert.match(logText(ui), /Checking radio before writing changes over USB-C/);
});

test('USB capability retries fail closed; a full unrecognized reply also does not authorize writes', async t => {
  const ui = await openProgrammer();
  t.after(ui.cleanup);
  const live = image(), imported = live.slice();
  imported[8 + 0x3000] ^= 0x10;
  const radio = ui.useMockRadio(live, {usb: true, logo: false,
    capabilities: [new Error('Radio timed out'), new Error('Radio timed out'), 'unrecognized']});
  await ui.upload(imported);
  ui.confirm();
  assert.equal(radio.probes(), 2);
  assert.equal(radio.enters(), 2);
  assert.equal(ui.get('write').disabled, true);
  assert.match(logText(ui), /no valid transport reply after retry; writing is disabled/);
  await ui.write();
  assert.equal(radio.probes(), 3);
  assert.equal(radio.enters(), 3);
  assert.equal(radio(), 0);
  assert.match(logText(ui), /H9LN reply missing or unrecognized; writing is disabled/);
  assert.match(ui.get('status').textContent, /write support could not be verified\. No data written/);
});

test('Show empty hides residual names from display and search without changing the image', async t => {
  const ui = await openProgrammer();
  t.after(ui.cleanup);
  const bytes = image();
  bytes.set(new TextEncoder().encode('Channel1'), 8 + 0x0d40 + 115 * 8);
  bytes.set([0x79, 0x27, 0x90, 0], 8 + 0x0d40 + 129 * 8);
  await ui.upload(bytes);
  ui.get('showAll').checked = true;
  ui.get('showAll').handlers.change();
  const rows = () => ui.get('channelRows').children[0].children;
  for (const n of [116, 130]) {
    assert.ok(rows()[n - 1].innerHTML.includes(`<td>${n}</td><td>—</td>`));
  }
  for (const [query, count] of [['Channel1', 0], ['116', 1], ['TEST', 1]]) {
    ui.get('search').value = query;
    ui.get('search').handlers.input();
    assert.equal(rows().length, count, query);
  }
  assert.deepEqual(ui.stateForTest().edited, bytes);
});

test('Copy via Open .img or JSON reads a new baseline and writes only mapped data after review', async t => {
  const ui = await openProgrammer();
  t.after(ui.cleanup);
  const source = image(0x48), target = image(0x47);
  source[0xca8] = 0x90; // HAM, TX display
  source[0xcb1] = 5;
  source[0xcb3] = 0;
  source[0x311a] = 42;
  source[0x2008] = 12;
  target[0xca8] = 0x09; // GMRS plus a reserved bit
  target[0xcb3] = 0x1c;
  target[0xcb1] = 1;
  const live = writeChannel(target, 199, {...readChannel(target, 1), tx:''});
  const before = live.slice();
  const file = writeChannel(source, 1, {...readChannel(source, 1), name:'HOME',
    tx:'146.52000', rxTone:{type:'ctcss',value:'67.0'}, txTone:{type:'dcs',value:'023',polarity:'R'}});
  const radio = ui.useMockRadio(live);
  await ui.copy(file);
  assert.equal(radio.enters(), 1);
  assert.equal(radio(), 0);
  assert.equal(ui.get('write').disabled, true);
  assert.match(ui.get('copySummary').textContent, /HAM.*GMRS.*1 channel.*removal/);
  assert.match(ui.get('writeConfirmation').textContent, /destination H9/);
  const state = ui.stateForTest();
  assert.deepEqual(state.originalBackup, before);
  assert.deepEqual(state.baseline, before);
  ui.confirm();
  assert.equal(ui.get('write').disabled, false);
  await ui.write();
  assert.equal(radio(), state.changed.length);
  assert.deepEqual(live, state.edited);
  assert.deepEqual(live.slice(0,8), before.slice(0,8));
  assert.equal(live[0xca8], 0x89);
  assert.equal(live[0xcb1], 5);
  for (const at of [0xcb3, 0x311a, 0x2008]) assert.equal(live[at],before[at]);
  assert.equal(readChannel(live,199).valid,false);
  assert.deepEqual(readChannel(live,1),readChannel(file,1));
  assert.deepEqual(ui.stateForTest().originalBackup, before);
  assert.match(ui.get('status').textContent, /read back/);
});

test('copy rejects other models and stops on destination memory or connection changes', async t => {
  const ui = await openProgrammer();
  t.after(ui.cleanup);
  const src = image(), live = image();
  const radio = ui.useMockRadio(live);
  src[3] = 0x33;
  await ui.copy(src);
  assert.match(ui.get('status').textContent, /not a TD-H9/);
  assert.equal(radio.enters(),0);
  src[3] = 0x39;
  src[0xcb1] = 4;
  src[0x306e] = 1;
  await ui.copy(exportPortable(src));
  ui.confirm();
  live[0x306e] = 2;
  await ui.write();
  assert.match(ui.get('status').textContent, /memory changed/);
  assert.equal(radio(),0);
  const second = ui.useMockRadio(image());
  ui.confirm();
  assert.equal(ui.get('write').disabled,true);
  await ui.write();
  assert.match(ui.get('status').textContent, /connection changed/);
  assert.equal(second(),0);
});

test('power suggestions follow actual TX, preserve operator choices and do not edit on open', async t => {
  const ui = await openProgrammer();
  t.after(ui.cleanup);
  const src = image(0x4e);
  await ui.upload(writeChannel(src,1,{...readChannel(src,1),rx:'467.56250',tx:'467.56250',power:2}));
  const power = ui.get('editPower');
  const input = (id, value) => { ui.get(id).value = value; ui.get(id).handlers.input(); };
  ui.startEdit(1);
  assert.equal(power.value,'2');
  assert.match(ui.get('powerHint').textContent,/0.5 W ERP/);
  ui.startEdit(2);
  input('editRx','462.5625');
  assert.equal(power.value,'1');
  input('editRx','467.7125');
  assert.equal(power.value,'0');
  input('editTx','467.7000');
  assert.equal(power.value,'2');
  input('editTx','467.6125');
  assert.equal(power.value,'0');
  input('editRx','146.52');
  assert.equal(power.value,'0');
  input('editTx','');
  assert.equal(ui.get('powerHint').hidden,true);
  ui.get('suggestTx').handlers.click();
  assert.equal(power.value,'2');
  power.value='0';
  power.handlers.change();
  input('editRx','462.5875');
  assert.equal(power.value,'0');
  input('editRx','146.55');
  assert.equal(power.value,'0');
  input('editRx','467.5625');
  ui.get('applyEdit').handlers.click();
  assert.equal(readChannel(ui.stateForTest().edited,2).power,0);
});

test('renamed H9 discovery is opt-in and keeps the UART service allowlist', async t => {
  const ui = await openProgrammer();
  t.after(ui.cleanup);
  const requests = [];
  ui.get('profile').value = 'auto';
  navigator.bluetooth.requestDevice = async options => { requests.push(options); throw new Error('Picker cancelled'); };
  await ui.get('connect').handlers.click();
  ui.get('showRenamed').checked = true;
  await ui.get('connect').handlers.click();
  assert.deepEqual(requests[0].filters,[{namePrefix:'TD-H9'}]);
  assert.equal(requests[1].acceptAllDevices,true);
  assert.equal(requests[1].filters,undefined);
  assert.ok(requests[0].optionalServices.length);
  assert.deepEqual(requests[0].optionalServices,requests[1].optionalServices);
});


test('one file picker offers both actions only when connected, and cancel or Escape preserves edits', async t => {
  const ui = await openProgrammer();
  t.after(ui.cleanup);
  assert.doesNotMatch(markup, /id="copyFile"|Copy from another H9/);
  assert.match(markup, /value="restore".*?Restore backup/s);
  assert.match(markup, /value="copy".*?Copy channels and settings to this radio/s);
  const original = image();
  await ui.upload(original);
  const changed = original.slice();
  changed[0xcb1] = 4;
  await ui.upload(exportPortable(changed));
  const dialog = ui.get('fileChoice');
  assert.equal(dialog.shown, undefined);
  assert.equal(ui.stateForTest().edited[0xcb1], 4);
  const radio = ui.useMockRadio(original);
  dialog.returnValue = 'copy';
  await ui.upload(original, 'escape');
  await ui.upload(original, 'cancel');
  assert.equal(dialog.shown, 2);
  assert.equal(dialog.open, false);
  assert.equal(ui.stateForTest().edited[0xcb1], 4);
  assert.equal(radio.enters(), 0);
  assert.equal(radio(), 0);
});

for (const archive of [false, true]) {
  test('connected JSON restore uses the latest destination backup, archive=' + archive, async t => {
    const ui = await openProgrammer();
    t.after(ui.cleanup);
    const target = image(), src = image();
    target[0xcb1] = 3;
    src[0xcb1] = 5;
    src[0x2008] = 8;
    const radio = ui.useMockRadio(target);
    await ui.upload(exportPortable(src, src, {archive}));
    assert.equal(ui.get('fileChoice').shown, 1);
    assert.equal(radio.enters(), 1);
    assert.equal(radio(), 0);
    const state = ui.stateForTest();
    assert.deepEqual(state.originalBackup, target);
    assert.deepEqual(state.baseline, target);
    assert.equal(state.edited[0xcb1], 5);
    assert.equal(state.edited[0x2008], target[0x2008]);
    assert.equal(ui.get('write').disabled, true);
    assert.match(ui.get('fileChoiceNote').textContent, archive ? /replaces/ : /merge/);
    ui.confirm();
    await ui.write();
    assert.equal(target[0xcb1], 5);
    assert.match(ui.get('status').textContent, /read back/);
  });
}
