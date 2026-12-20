import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { APP_START, FLASH_SIZE, IMAGE_SIZE, SECTOR_SIZE, crc16, decodePackage, loadBuildPackage, loadStockSeed, sha256 } from '../dist/firmware-update/firmware.mjs';
import { FAR_START, FAR_END } from '../dist/firmware-update/far-region.mjs';
import { BackupStoppedError, createHidArchive, loadHidArchive } from '../dist/firmware-update/readback.mjs';
import { captureBackup, DiagnosticHid, prepareFiles, readConfig, returningPort } from '../dist/diagnostic-backup/backup.mjs';
import { ResourceRadio } from '../dist/boot-logo/radio.mjs';
import { CONFIG_SIZE, PAIRED_TYPE, validConfig } from '../dist/diagnostic-backup/config.mjs';
import { identifyFirmware } from '../dist/diagnostic-backup/version.mjs';
import { onRequest } from '../functions/api/diagnostic-backup.js';

const fixture = await loadBuildPackage(new Uint8Array(await readFile(new URL('../dist/firmware-update/h9-toolbox-firmware-v0.1.5.fw', import.meta.url))));
const versions = { baseVersion: '1.0.38', toolboxVersion: '0.1.5' };
const storageOptions = { expirationTtl: 2592000, metadata: versions };
const radio = new Uint8Array(FLASH_SIZE).fill(0xff);
radio.set(fixture.image);
radio[APP_START + 42] ^= 8;
radio.fill(0x33, IMAGE_SIZE, FAR_START);
radio.fill(0x44, FAR_START, FAR_END);
radio.fill(0x55, FAR_END);
const privateArchive = await createHidArchive(radio.slice(APP_START), 'do-not-forward-metadata');

test('diagnostics block every command except initialization and CRC queries', async () => {
  const device = new EventTarget();
  device.sendReport = () => { throw new Error('transport called'); };
  const hid = new DiagnosticHid(device);
  for (let i = 0; i < 256; i++) {
    await assert.rejects(hid.exchange(i), i === 0xc0 || i === 0xc4 ? /transport called/ : /only reads/);
  }
});

test('unknown firmware gets a complete verified capture without any stock reference', async () => {
  const bytes = new Uint8Array(FLASH_SIZE - APP_START).fill(0xff);
  bytes[0] = 7;
  bytes[bytes.length - 1] = 11;
  const blank = crc16(bytes.subarray(SECTOR_SIZE, SECTOR_SIZE * 2));
  const crc = offset => offset && offset + SECTOR_SIZE < bytes.length ? blank : crc16(bytes.subarray(offset, offset + SECTOR_SIZE));
  let progress = 0;
  const crcs = async (base, count) => Array.from({ length: count }, (_, index) => crc(base + index * SECTOR_SIZE));
  const hid = { crcs, windowCrcs: crcs };
  const archive = await captureBackup(hid, (done, total) => { progress = done / total; }, () => false);
  assert.equal(progress, 1);
  assert.deepEqual((await loadHidArchive(archive, fixture.image)).accessible, bytes);
  assert.equal((await prepareFiles(archive)).firmware, null);
  await assert.rejects(captureBackup(hid, () => {}, () => true), BackupStoppedError);
  await assert.rejects(captureBackup({ crcs, windowCrcs: async () => { throw new Error('disconnect'); } }, () => {}, () => false), /disconnect/);
});

test('version detection reads vendor and Toolbox fields, including release candidates', async () => {
  const seed = new Uint8Array(await readFile(new URL('../dist/firmware-update/h9-toolbox-firmware-stock-sectors.bin', import.meta.url)));
  const stock = await loadStockSeed(seed, fixture.image);
  assert.deepEqual(identifyFirmware(stock), { baseVersion: '1.0.38', toolboxVersion: null });
  const rc = new Uint8Array(await readFile(new URL('../firmware-research/module-loader/releases/0.1.12-rc.2/h9-toolbox-firmware-v0.1.12-rc.2.fw', import.meta.url)));
  assert.deepEqual(identifyFirmware(decodePackage(rc)), { baseVersion: '1.0.38', toolboxVersion: '0.1.12-rc.2' });
  // Model is still recognizable when the version is missing. Never pick
  // one of the unrelated V1.0.x strings earlier in the application.
  stock[0xb69bb] ^= 1;
  assert.deepEqual(identifyFirmware(stock), { baseVersion: null, toolboxVersion: null });
  const flash = new Uint8Array(FLASH_SIZE);
  flash.set(stock);
  const files = await prepareFiles(await createHidArchive(flash.slice(APP_START), 'V1.0.99'));
  assert.equal(files.baseVersion, null);
  assert.ok(files.firmware);
  assert.equal(identifyFirmware(new Uint8Array(IMAGE_SIZE)), null);
});

test('full private download and firmware share round trip separately and keep unknown changes', async () => {
  const { firmware, fullHash, firmwareHash, baseVersion, toolboxVersion } = await prepareFiles(privateArchive);
  assert.deepEqual({ baseVersion, toolboxVersion }, versions);
  assert.equal(await sha256(privateArchive), fullHash);
  assert.equal(await sha256(firmware), firmwareHash);
  assert.ok(!new TextDecoder().decode(firmware.subarray(0, 512)).includes('do-not-forward'));
  const loaded = await loadHidArchive(firmware, fixture.image);
  assert.deepEqual(loaded.accessible, new Uint8Array([...radio.slice(APP_START, IMAGE_SIZE), ...radio.slice(FAR_START, FAR_END)]));
  await assert.rejects(prepareFiles(firmware), /full diagnostic/);
  const bad = privateArchive.slice();
  bad[bad.length - 1] ^= 1;
  await assert.rejects(prepareFiles(bad), /checksum/);
});

test('private inbox only stores canonical firmware and never serves a backup', async () => {
  const origin = 'https://dev.h9toolbox.com';
  const { firmware, firmwareHash } = await prepareFiles(privateArchive);
  const stored = [];
  const env = { DIAGNOSTIC_BACKUPS: { async put(...args) { stored.push(args); } } };
  const request = (body, options = {}, bindings = env) => onRequest({
    request: new Request(origin + '/api/diagnostic-backup', body ? {
      method: 'POST', body, headers: { Origin: origin, 'Content-Length': body.length,
        'Content-Type': 'application/octet-stream', 'X-Firmware-SHA256': firmwareHash, ...options }
    } : {}), env: bindings
  });
  assert.deepEqual(await (await request(null, {}, {})).json(), { enabled: false });
  assert.equal((await request(firmware, {}, {})).status, 503);
  assert.equal((await request(privateArchive)).status, 413);
  assert.equal((await request(firmware, { Origin: 'https://other.example' })).status, 403);
  assert.equal((await request(firmware, { 'X-Firmware-SHA256': 'wrong' })).status, 400);
  const bad = firmware.slice();
  bad[bad.length - 1] ^= 1;
  assert.equal((await request(bad)).status, 400);
  const extra = await createHidArchive(radio.slice(APP_START, IMAGE_SIZE), 'extra metadata', radio.slice(FAR_START, FAR_END));
  assert.equal((await request(extra, { 'X-Firmware-SHA256': await sha256(extra) })).status, 400);
  assert.equal(stored.length, 0);
  const success = await request(firmware);
  assert.equal(success.status, 201);
  assert.deepEqual(await success.json(), { sha256: firmwareHash });
  assert.deepEqual(stored, [[`firmware/${firmwareHash}.h9hid`, firmware, storageOptions]]);
  assert.deepEqual(await (await request()).json(), { enabled: true });
});

function settingsFixture(mode = 0x4e) {
  const image = Uint8Array.from({ length: 12616 }, (_, i) => i & 255);
  image.set([0x54, 0x44, 0x48, 0x39, 255, 255, 255, mode]);
  return image;
}

test('settings capture matches the programmer image and sends only handshake, reads and exit', async () => {
  for (const mode of [0x4e, 0x48, 0x47]) {
    const expected = settingsFixture(mode);
    const commands = [];
    const clone = new ResourceRadio({ transport: 'serial', write: async bytes => {
      commands.push(bytes[0]);
      switch (bytes[0]) {
        case 0x50: case 0x06: return clone.receive(Uint8Array.of(6));
        case 0x02: return clone.receive(expected.slice(0, 8));
        case 0x45: return;
        case 0x52: {
          const offset = bytes[1] * 256 + bytes[2];
          assert.equal(offset, (commands.length - 4) * 32);
          assert.equal(bytes[3], 32);
          clone.receive(Uint8Array.of(0x57, bytes[1], bytes[2], 32));
          const payload = expected.slice(8 + offset, 40 + offset);
          clone.receive(payload);
          if (mode !== 0x48) clone.receive(Uint8Array.of(payload.reduce((a, b) => a + b, 0)));
          return;
        }
        default: assert.fail('Unexpected clone command');
      }
    } });
    let progress;
    assert.deepEqual(await readConfig(clone, ratio => { progress = ratio; }), expected);
    assert.equal(progress, 1);
    assert.deepEqual(commands, [0x50, 2, 6, ...Array(394).fill(0x52), 0x45]);
  }
});

test('failed settings reads exit programming without producing a partial image', async () => {
  let exits = 0;
  const clone = {
    enterProgramming: async () => settingsFixture().slice(0, 8),
    readBlock: async () => new Uint8Array(31),
    leaveProgramming: async () => { exits++; }
  };
  await assert.rejects(readConfig(clone), /Incomplete/);
  clone.readBlock = async () => { throw new Error('disconnected'); };
  await assert.rejects(readConfig(clone), /disconnected/);
  clone.enterProgramming = async () => settingsFixture(0).slice(0, 8);
  await assert.rejects(readConfig(clone), /identity/);
  assert.equal(exits, 3);
});

test('auto-connect only uses one newly visible authorized H9 port', async () => {
  const port = { getInfo: () => ({ usbVendorId: 0x4c4a, usbProductId: 0x4155 }) };
  const other = { getInfo: () => ({ usbVendorId: 0x4c4a, usbProductId: 0x2342 }) };
  const wait = async () => {};
  const serial = { getPorts: async () => [other, port] };
  assert.equal(await returningPort(serial, [], wait), port);
  assert.equal(await returningPort(serial, [port], wait), null);
  serial.getPorts = async () => [port, { ...port }];
  assert.equal(await returningPort(serial, [], wait), null);
  serial.getPorts = async () => [other];
  assert.equal(await returningPort(serial, [], wait), null);
});

test('paired inbox validates both files before storage and confirms both hashes', async () => {
  const origin = 'https://dev.h9toolbox.com';
  const { firmware, firmwareHash } = await prepareFiles(privateArchive);
  const stored = [];
  const env = { DIAGNOSTIC_BACKUPS: { async put(...args) { stored.push(args); } } };
  const config = settingsFixture();
  assert.equal(config.length, CONFIG_SIZE);
  assert.ok(validConfig(config));
  const settingsHash = await sha256(config);
  async function send(image, options = {}, archive = firmware) {
    const body = new Uint8Array(archive.length + image.length);
    body.set(archive);
    body.set(image, archive.length);
    return onRequest({ env, request: new Request(origin + '/api/diagnostic-backup', {
      method: 'POST', body, headers: { Origin: origin, 'Content-Length': body.length,
        'Content-Type': PAIRED_TYPE, 'X-Firmware-SHA256': await sha256(archive),
        'X-Settings-SHA256': await sha256(image), ...options }
    }) });
  }
  assert.equal((await send(config, {}, privateArchive)).status, 413);
  assert.equal((await send(config, { 'Content-Type': 'application/octet-stream' })).status, 400);
  assert.equal((await send(config, { 'X-Settings-SHA256': 'wrong' })).status, 400);
  assert.equal((await send(config, { 'X-Firmware-SHA256': 'wrong' })).status, 400);
  assert.equal((await send(config.slice(0, -1))).status, 400);
  assert.equal((await send(settingsFixture(0))).status, 400);
  assert.equal(stored.length, 0);
  const success = await send(config);
  assert.equal(success.status, 201);
  assert.deepEqual(await success.json(), { sha256: firmwareHash, settingsSha256: settingsHash });
  assert.deepEqual(stored, [
    [`firmware/${firmwareHash}.h9hid`, firmware, storageOptions],
    [`settings/${firmwareHash}/${settingsHash}.img`, config, storageOptions]
  ]);
});
