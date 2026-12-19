import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { APP_START, FLASH_SIZE, IMAGE_SIZE, SECTOR_SIZE, crc16, loadBuildPackage, sha256 } from '../dist/firmware-update/firmware.mjs';
import { FAR_START, FAR_END } from '../dist/firmware-update/far-region.mjs';
import { BackupStoppedError, createHidArchive, loadHidArchive } from '../dist/firmware-update/readback.mjs';
import { captureBackup, DiagnosticHid, prepareFiles } from '../dist/diagnostic-backup/backup.mjs';
import { onRequest } from '../functions/api/diagnostic-backup.js';

const fixture = await loadBuildPackage(new Uint8Array(await readFile(new URL('../dist/firmware-update/h9-toolbox-firmware-v0.1.5.fw', import.meta.url))));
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

test('full private download and firmware share round trip separately and keep unknown changes', async () => {
  const { firmware, fullHash, firmwareHash } = await prepareFiles(privateArchive);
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
  assert.deepEqual(stored, [[`firmware/${firmwareHash}.h9hid`, firmware, { expirationTtl: 2592000 }]]);
  assert.deepEqual(await (await request()).json(), { enabled: true });
});
