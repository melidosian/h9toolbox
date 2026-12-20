// TD-H9 v1.0.38 HID updater. The package is supplied locally and never uploaded.
export const APP_START = 0x5000;
export const IMAGE_SIZE = 0xda000;
export const FLASH_SIZE = 0x100000;
export const SECTOR_SIZE = 4096;
export const APRS_STAGE_START = 0xf4000;
export const APRS_STAGE_END = 0xfa000;
export const RESIDENT_START = 0xfa000;
export const RESIDENT_END = 0xfc000;
export const STOCK_PACKAGE_SHA256 = 'c4d0beb5281f3a06d7a56083e1744b925f78ff9917c8364e006418ff0bbd0cd6';
export const STOCK_IMAGE_SHA256 = '74243eaed19fe0c3e5fbb3ef3c46442f71ee8f7c216f214d322894d26ce4e648';
// Hosted release combines the Toolbox app loader, the Bluetooth KISS hooks,
// and the on-radio updater. Keep the original unversioned .fw as the pinned
// v0.1.4 reference for Doom and the KISS patch builder.
export const BUILD = {
  label: 'H9 Toolbox Firmware v0.1.5',
  version: '0.1.5',
  packageFile: 'h9-toolbox-firmware-v0.1.5.fw',
  packageSha256: 'b1c26380caaf2e80e1c41835a1c7a5e839cc6d6957facf8c1c6b1e16128c3d01',
  imageSha256: '9dc88f01a011430f9dfab1ea708cf572906dfb09269d5d11db5cf98a74a09991',
  stockSeedFile: 'h9-toolbox-firmware-stock-sectors.bin',
  stockSeedSha256: '9c6dbe4e561e01c6208eac0460d2f8f4b4570e3a6ac89a68862cd32ae20e2f29',
  sectors: [0x5000, 0x62000, 0x64000, 0x7d000, 0x7e000, 0x7f000, 0x8b000, 0x8c000, 0x8d000, 0xaa000, 0xac000, 0xae000, 0xaf000, 0xd9000],
  aprsStageFile: 'h9-toolbox-aprs-v1.0.15x.bin',
  aprsStageSha256: 'a180b40cd9903046c67b8e5495e77d20e0e871562a24fb64086c5de2d62f3282',
};
// Earlier images are reconstructed from their own sector seeds.
export const PREVIOUS = [
  { id: 'toolbox1', label: 'Brick Breaker build of H9 Toolbox Firmware', file: 'H9-Toolbox-Firmware-1-',
    seedFile: 'h9-toolbox-firmware-1-sectors.bin',
    seedSha256: 'd55c4a149c4e8c7fb085c8636af7c5dba5bc6946c41ac87706e771b9246bdae0',
    imageSha256: '83f79fb3281c37ab22a4fd3f154a6c52a50d3cf0d8063b546eb47ce3c603bac6',
    sectors: [0x5000, 0x62000, 0x64000, 0x7d000, 0x7e000, 0x7f000, 0x8b000, 0x8c000, 0x8d000, 0xac000, 0xae000, 0xd9000] },
  { id: 'original', label: 'original Brick Breaker', file: 'Brick-Breaker-',
    seedFile: 'brick-breaker-original-sectors.bin',
    seedSha256: '20b68f5a1491797438bfe5bb267647e26a981127cb14602a7139e50d54e2a1d4',
    imageSha256: '741bbeb87eb84cd7c6988054c56a267bb73c89bbe5cc74dc4e5bc0d75ce7e193',
    sectors: [0x5000, 0x62000, 0x64000, 0x7d000, 0x7e000, 0x7f000, 0x8b000, 0x8c000, 0x8d000, 0xaa000, 0xac000, 0xae000, 0xaf000, 0xd9000] },
  { id: 'preview', label: 'H9 Toolbox Firmware app-loader preview', file: 'H9-Toolbox-Firmware-preview-',
    seedFile: 'h9-toolbox-firmware-preview-sectors.bin',
    seedSha256: '989a28d5563e9039c761ed0a61737714230c4200d7b8ffa75615ebc91534af47',
    imageSha256: '79858310c73879a360e3f8c0cfb003a0043d74593a05421ddeb6f81b728bbcc1',
    sectors: [0x5000, 0x62000, 0x64000, 0x7d000, 0x7e000, 0x7f000, 0x8b000, 0x8c000, 0x8d000, 0xac000, 0xd9000] },
  { id: 'release1', label: 'H9 Toolbox Firmware (app loader, first release)', file: 'H9-Toolbox-Firmware-release1-',
    seedFile: 'h9-toolbox-firmware-release1-sectors.bin',
    seedSha256: '3fc81f00668f67c50e7aa42d48951c2f44cc624e9a11139d4ac0d007e05250a8',
    imageSha256: '08d2409af07979f46b1591e28c04e0c86c6575ef97150f23d153bf5832f9b160',
    sectors: [0x5000, 0x62000, 0x64000, 0x7d000, 0x7e000, 0x7f000, 0x8b000, 0x8c000, 0x8d000, 0xac000, 0xd9000] },
  { id: 'release2', label: 'H9 Toolbox Firmware (app loader with GPS recorder)', file: 'H9-Toolbox-Firmware-release2-',
    seedFile: 'h9-toolbox-firmware-release2-sectors.bin',
    seedSha256: 'b09d719e2dfab44a1aec48020630915b7e0e6864d4f85965912b36afe11fe460',
    imageSha256: '2f5e428d307a9f224cecbbd6c010ae84a70f9e7fc9c3be18c01f40d28ac97da6',
    sectors: [0x5000, 0x62000, 0x64000, 0x7d000, 0x7e000, 0x7f000, 0x8b000, 0x8c000, 0x8d000, 0xac000, 0xd9000] },
  { id: 'release3', label: 'H9 Toolbox Firmware (app loader with satellite tracker)', file: 'H9-Toolbox-Firmware-release3-',
    seedFile: 'h9-toolbox-firmware-release3-sectors.bin',
    seedSha256: '5a3290a835aba9f8166d462ee8a3df39f841aa668890dc41d8cb7d785b6656a4',
    imageSha256: '6663c809b61d56d0b81c2f4f85225d61c77f124d1041e39c45769954a863c9dd',
    sectors: [0x5000, 0x62000, 0x64000, 0x7d000, 0x7e000, 0x7f000, 0x8b000, 0x8c000, 0x8d000, 0xac000, 0xd9000] },
  { id: 'release4', label: 'H9 Toolbox Firmware (app loader before return-to-radio)', file: 'H9-Toolbox-Firmware-release4-',
    seedFile: 'h9-toolbox-firmware-release4-sectors.bin',
    seedSha256: '744aa29d7ae264d25a694a21a095eec08b775e35cbb7bfb245d2569fe49d9e3f',
    imageSha256: 'a87fc7746bdf4e96538e443d6cc9c2db75ec0047c9ab00af3735e9ed937ce6c5',
    sectors: [0x5000, 0x62000, 0x64000, 0x7d000, 0x7e000, 0x7f000, 0x8b000, 0x8c000, 0x8d000, 0xac000, 0xd9000] },
  { id: 'release5', label: 'H9 Toolbox Firmware (return to radio from the menu)', file: 'H9-Toolbox-Firmware-release5-',
    seedFile: 'h9-toolbox-firmware-release5-sectors.bin',
    seedSha256: '2682ad71048fc0791a692ac6684070a0622df20cc6c29b9a884952d74b4fb2d9',
    imageSha256: '883dc4a750ab368fd0cbf7f5cc3aa34ee2689757549ffcef074ce9d2f54f417b',
    sectors: [0x5000, 0x62000, 0x64000, 0x7d000, 0x7e000, 0x7f000, 0x8b000, 0x8c000, 0x8d000, 0xac000, 0xd9000] },
  { id: 'release6', label: 'H9 Toolbox Firmware (leave for the radio, before version numbers)', file: 'H9-Toolbox-Firmware-release6-',
    seedFile: 'h9-toolbox-firmware-release6-sectors.bin',
    seedSha256: '8fde5fb26f00d1844384f6f11ccd942c6fb40afd8cc8c45f5aaf50a05fad0e64',
    imageSha256: 'da69389b2ab6462ada8cda26c194f2b900fb385da07643e8fda9543c6c4b6280',
    sectors: [0x5000, 0x62000, 0x64000, 0x7e000, 0x7f000, 0x8b000, 0x8c000, 0x8d000, 0xac000, 0xd9000] },
  { id: 'release7', label: 'H9 Toolbox Firmware v0.1.4', file: 'H9-Toolbox-Firmware-release7-',
    seedFile: 'h9-toolbox-firmware-release7-sectors.bin',
    seedSha256: 'afcd6860d335a35fc878b655a5d81263a6d25fe303b94561fc2c4f3df09a8fb1',
    imageSha256: '7126059a9636d06192882f6c2c4faa96e405bb4e0228dace7190eb2b85e50c9b',
    sectors: [0x5000, 0x62000, 0x64000, 0x7e000, 0x7f000, 0x8b000, 0x8c000, 0x8d000, 0xac000, 0xd9000] },
];
const KEY = new Uint8Array([0x4e, 0x61, 0xbc, 0x00]); // 12345678, little endian

export function crc16(bytes) {
  let crc = 0;
  for (const value of bytes) {
    crc ^= value << 8;
    for (let bit = 0; bit < 8; bit++) crc = ((crc << 1) ^ ((crc & 0x8000) ? 0x1021 : 0)) & 0xffff;
  }
  return crc;
}

export async function sha256(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
}

function same(a, b) { return a.length === b.length && a.every((value, index) => value === b[index]); }
function requireValue(condition, message) { if (!condition) throw new Error(message); }

async function loadPackage(bytes, expectedPackageHash, expectedImageHash, kind) {
  requireValue(bytes.length >= 0x200 && bytes.length <= 16 * 1024 * 1024, 'Invalid firmware package size.');
  const packageHash = await sha256(bytes);
  requireValue(packageHash === expectedPackageHash, `This is not the verified ${kind} TD-H9 v1.0.38 package.`);
  const image = decodePackage(bytes);
  requireValue(image.length === IMAGE_SIZE && await sha256(image) === expectedImageHash, `Firmware image does not match the verified ${kind} image.`);
  return { image, packageHash, kind };
}

// The flash.bin image of any well-formed TD-H9 .fw package (header, file list
// and image CRCs checked; no hash pin). Callers pin or check what they need.
export function decodePackage(bytes) {
  requireValue(bytes.length >= 0x200 && bytes.length <= 16 * 1024 * 1024, 'Invalid firmware package size.');
  const header = bytes.slice(0, 0x200);
  let key = 0xf181;
  for (let index = 0; index < 0x40; index++) {
    header[index] ^= key & 0xff;
    key = ((key << 1) ^ ((key & 0x8000) ? 0x1021 : 0)) & 0xffff;
  }
  const view = new DataView(header.buffer);
  requireValue(crc16(header.slice(2, 0x40)) === view.getUint16(0, true), 'Firmware header CRC is invalid.');
  requireValue(view.getUint32(4, true) === bytes.length && view.getUint32(12, true) === 0x200, 'Firmware package length is invalid.');
  requireValue(new TextDecoder().decode(header.slice(16, 22)) === 'AC695X', 'Firmware chip type is not AC695X.');
  const count = view.getUint16(8, true);
  requireValue(count >= 1 && count <= 7, 'Firmware file count is invalid.');
  const directoryEnd = 0x40 + 0x50 * count;
  requireValue(crc16(bytes.subarray(0x40, directoryEnd)) === view.getUint16(2, true), 'Firmware file list CRC is invalid.');
  let image;
  for (let entry = 0; entry < count; entry++) {
    const record = bytes.slice(0x40 + entry * 0x50, 0x40 + (entry + 1) * 0x50);
    key = 0xf181;
    for (let index = 0; index < record.length; index++) {
      record[index] ^= key & 0xff;
      key = ((key << 1) ^ ((key & 0x8000) ? 0x1021 : 0)) & 0xffff;
    }
    const rv = new DataView(record.buffer);
    const name = new TextDecoder().decode(record.slice(64, 80)).split('\0')[0];
    if (rv.getUint16(0, true) === 0 && name === 'flash.bin') {
      requireValue(!image, 'Duplicate firmware image.');
      const offset = rv.getUint32(8, true), size = rv.getUint32(12, true);
      requireValue(offset >= Math.max(0x200, directoryEnd) && offset + size <= bytes.length, 'Firmware image extends past the package.');
      image = bytes.slice(offset, offset + size);
      requireValue(crc16(image) === rv.getUint16(4, true), 'Firmware image CRC is invalid.');
    }
  }
  requireValue(image, 'No firmware image (flash.bin) in the package.');
  return image;
}

export function loadStockPackage(bytes) {
  return loadPackage(bytes, STOCK_PACKAGE_SHA256, STOCK_IMAGE_SHA256, 'stock');
}

export function loadBuildPackage(bytes) {
  return loadPackage(bytes, BUILD.packageSha256, BUILD.imageSha256, 'build');
}

// Replace `sectors` of a verified image with hosted bytes and check the result.
async function rebuildImage(base, baseSha256, seed, seedSha256, sectors, resultSha256, label) {
  requireValue(seed.length === sectors.length * SECTOR_SIZE && await sha256(seed) === seedSha256,
    `Hosted ${label} sectors are corrupt or unexpected.`);
  requireValue(base.length === IMAGE_SIZE && await sha256(base) === baseSha256, 'Build image is unexpected.');
  const image = base.slice();
  sectors.forEach((physical, index) => image.set(seed.subarray(index * SECTOR_SIZE, (index + 1) * SECTOR_SIZE), physical));
  requireValue(await sha256(image) === resultSha256, `Hosted sectors do not rebuild the exact ${label} image.`);
  return image;
}

export function loadStockSeed(bytes, buildImage) {
  return rebuildImage(buildImage, BUILD.imageSha256, bytes, BUILD.stockSeedSha256, BUILD.sectors, STOCK_IMAGE_SHA256, 'stock v1.0.38');
}

export function loadPreviousImage(bytes, buildImage, previous) {
  return rebuildImage(buildImage, BUILD.imageSha256, bytes, previous.seedSha256, previous.sectors, previous.imageSha256, previous.label);
}

// Sectors (below IMAGE_SIZE) where the radio's CRCs differ from exact stock.
export function stockDifferences(current, stock) {
  const result = [];
  for (let physical = APP_START; physical < IMAGE_SIZE; physical += SECTOR_SIZE) {
    if (current[(physical - APP_START) / SECTOR_SIZE] !== crc16(stock.subarray(physical, physical + SECTOR_SIZE))) result.push(physical);
  }
  return result;
}

// "Stock-compatible": a radio (or backup) that is exact stock v1.0.38 in every
// sector the installer does not rewrite. Installing H9 Toolbox Firmware writes
// only BUILD.sectors, so whatever those hold (for example leftovers of an older
// firmware after an official update) is replaced, and the result is still the
// exact package. Returns the differing sectors (all pinned), or null.
export function stockCompatible(current, stock) {
  const differing = stockDifferences(current, stock);
  return differing.every(physical => BUILD.sectors.includes(physical)) ? differing : null;
}

// Flash holds the application encrypted: each 32-byte block is XORed with a
// CRC stream (key 0xF181 ^ ((flash - 0x5000) >> 2), stepped per byte).
function decryptFlash(image) {
  const out = new Uint8Array(Math.max(0, image.length - APP_START));
  for (let flash = APP_START; flash < image.length; flash += 32) {
    let key = (0xf181 ^ ((flash - APP_START) >> 2)) & 0xffff;
    for (let i = 0; i < 32 && flash + i < image.length; i++) {
      out[flash - APP_START + i] = image[flash + i] ^ (key & 0xff);
      key = ((key << 1) ^ ((key & 0x8000) ? 0x1021 : 0)) & 0xffff;
    }
  }
  return out;
}

// A TD-H9 application carries its model name ("TD-H9", at app+0xB162A in
// v1.0.38); another model's does not. Full-image installs on an unrecognised
// radio require it, since the stock-compatibility check (which implies the
// model) no longer applies.
export function decodeH9Application(image) {
  const plain = decryptFlash(image), name = new TextEncoder().encode('TD-H9');
  outer: for (let i = 0; i + name.length <= plain.length; i++) {
    if (plain[i] !== name[0]) continue;
    for (let k = 1; k < name.length; k++) if (plain[i + k] !== name[k]) continue outer;
    return plain;
  }
  return null;
}

export function looksLikeH9(image) {
  return decodeH9Application(image) !== null;
}

export function verifyStockCompatible(image, stock) {
  requireValue(image.length === IMAGE_SIZE, 'Select a raw 0xDA000-byte full-flash backup.');
  const crcs = expectedCrcs(image);
  requireValue(stockCompatible(crcs, stock), `${BUILD.label} requires a stock v1.0.38 main-firmware backup (it differs from stock outside the sectors the install rewrites). No writes allowed.`);
}

export async function verifyStockBackup(image) {
  requireValue(image.length === IMAGE_SIZE && await sha256(image) === STOCK_IMAGE_SHA256,
    `${BUILD.label} requires an exact stock v1.0.38 main-firmware backup. No writes allowed.`);
}

// For a radio that matches no known image: which known image it is closest to
// and where it differs (sector addresses), so a report says what to look at.
export function describeMismatch(current, images) {
  let best = null;
  for (const [name, image] of images) {
    if (!image) continue;
    const differing = [];
    for (let physical = APP_START; physical < IMAGE_SIZE; physical += SECTOR_SIZE) {
      if (current[(physical - APP_START) / SECTOR_SIZE] !== crc16(image.subarray(physical, physical + SECTOR_SIZE))) differing.push(physical);
    }
    if (!best || differing.length < best.differing.length) best = { name, differing };
  }
  if (!best) return '';
  const label = best.name === 'stock' ? 'stock v1.0.38' : best.name === 'build' ? BUILD.label : best.name;
  const total = (IMAGE_SIZE - APP_START) / SECTOR_SIZE;
  const shown = best.differing.slice(0, 16).map(physical => `0x${physical.toString(16)}`).join(', ');
  return `Closest: ${label}, ${best.differing.length} of ${total} firmware sectors differ (${shown}${best.differing.length > 16 ? ', …' : ''}).`;
}

// Which known image the radio holds, by sector CRC: `images` is a list of
// [name, image] pairs.
export function classifyRadio(current, images) {
  requireValue(current.length === (FLASH_SIZE - APP_START) / SECTOR_SIZE,
    'Incomplete radio CRC scan.');
  const matches = image => {
    for (let physical = APP_START; physical < IMAGE_SIZE; physical += SECTOR_SIZE) {
      const index = (physical - APP_START) / SECTOR_SIZE;
      if (current[index] !== crc16(image.subarray(physical, physical + SECTOR_SIZE))) return false;
    }
    return true;
  };
  const found = images.find(([, image]) => image && matches(image));
  if (found) return found[0];
  throw new Error(`Radio is neither exact stock v1.0.38, ${BUILD.label}, nor an earlier H9 Toolbox build. No backup seed accepted. ${describeMismatch(current, images)}`);
}

export async function loadBackup(bytes, target) {
  requireValue(bytes.length === IMAGE_SIZE, 'Select a raw 0xDA000-byte full-flash backup, not a Bluetooth .img.');
  requireValue(same(bytes.slice(0, APP_START), target.slice(0, APP_START)), 'Boot region differs. HID cannot update the first 0x5000 bytes.');
  // The first 32 bytes contain the encrypted flash header. Exact equality above
  // checks product ID, flash capacity and chip metadata without reinterpreting it.
  return { image: bytes, hash: await sha256(bytes) };
}

export function makePacket(command, body = new Uint8Array()) {
  requireValue(body.length <= 56, 'HID payload is too long.');
  const report = new Uint8Array(64);
  const view = new DataView(report.buffer);
  report.set([0xaa, 0x55]);
  view.setUint16(2, body.length + 2, true);
  report[4] = command;
  report.set(body, 6);
  for (let i = 4; i < 6 + body.length; i++) report[i] ^= KEY[(i - 4) % 4];
  view.setUint16(6 + body.length, crc16(report.slice(0, 6 + body.length)), true);
  return report;
}

export function parseReply(report, command) {
  requireValue(report.length === 64 && report[0] === 0xaa && report[1] === 0x55, 'Malformed HID reply.');
  const view = new DataView(report.buffer, report.byteOffset, report.byteLength);
  const length = view.getUint16(2, true), end = 4 + length;
  requireValue(length >= 2 && length <= 58, 'Invalid HID reply length.');
  requireValue(crc16(report.slice(0, end)) === view.getUint16(end, true), 'HID reply CRC mismatch.');
  const content = report.slice(4, end);
  for (let i = 0; i < content.length; i++) content[i] ^= KEY[i % 4];
  requireValue(content[0] === command, 'Unexpected HID reply command.');
  requireValue(content[1] === 0, `Radio rejected HID command 0x${command.toString(16)} (status ${content[1]}).`);
  return content.slice(2);
}

function u32(...values) {
  const data = new Uint8Array(values.length * 4), view = new DataView(data.buffer);
  values.forEach((value, index) => view.setUint32(index * 4, value, true));
  return data;
}

export class H9Hid {
  constructor(device) { this.device = device; }
  async reboot({ events = navigator.hid, timeoutMs = 6000 } = {}) {
    let onDisconnect, timer, sendError;
    const disconnected = new Promise(resolve => {
      onDisconnect = event => {
        if (event.device === this.device) resolve(true);
      };
      events.addEventListener('disconnect', onDisconnect);
      timer = setTimeout(() => resolve(false), timeoutMs);
    });
    // The reboot can tear down USB before sendReport completes. Wait for the
    // radio's disconnect event instead of expecting a reply to command 0xCA.
    try {
      void this.device.sendReport(0, makePacket(0xca)).catch(error => { sendError = error; });
      if (await disconnected) return true;
      if (sendError) throw sendError;
      return false;
    } finally {
      clearTimeout(timer);
      events.removeEventListener('disconnect', onDisconnect);
    }
  }
  async exchange(command, body = new Uint8Array()) {
    const device = this.device;
    let cancel;
    const reply = new Promise((resolve, reject) => {
      const timer = setTimeout(() => { device.removeEventListener('inputreport', onReport); reject(new Error(`Radio timed out on command 0x${command.toString(16)}.`)); }, 5000);
      function onReport(event) {
        if (event.reportId !== 0) return;
        clearTimeout(timer);
        device.removeEventListener('inputreport', onReport);
        try { resolve(parseReply(new Uint8Array(event.data.buffer, event.data.byteOffset, event.data.byteLength), command)); }
        catch (error) { reject(error); }
      }
      device.addEventListener('inputreport', onReport);
      cancel = () => { clearTimeout(timer); device.removeEventListener('inputreport', onReport); };
    });
    try { await device.sendReport(0, makePacket(command, body)); }
    catch (error) {
      cancel();
      throw error;
    }
    return reply;
  }
  async initialize() {
    const body = new Uint8Array(17);
    body.set(new TextEncoder().encode('app_dir_head'));
    const result = await this.exchange(0xc0, body);
    requireValue(result.length === 16, 'Invalid update geometry reply.');
    const view = new DataView(result.buffer);
    const geometry = { address: view.getUint32(0, true), length: view.getUint32(4, true), eraseOffset: view.getUint32(8, true), blockSize: view.getUint32(12, true) };
    // The observed recovery tool checks address, erase offset and sector size.
    // The length describes the named app_dir_head file, not a proven flash limit.
    requireValue(geometry.address === APP_START && geometry.eraseOffset === 0 && geometry.blockSize === SECTOR_SIZE, 'Unexpected radio update geometry.');
    return geometry;
  }
  async crcs(relative, count) {
    requireValue(relative % SECTOR_SIZE === 0 && count >= 1 && count <= 16 && relative + count * SECTOR_SIZE <= FLASH_SIZE - APP_START, 'Invalid CRC request.');
    const data = await this.exchange(0xc4, u32(relative, count * SECTOR_SIZE, SECTOR_SIZE));
    requireValue(data.length === count * 2, 'Invalid CRC reply length.');
    const view = new DataView(data.buffer);
    return Array.from({ length: count }, (_, index) => view.getUint16(index * 2, true));
  }
  // Observed on the TD-H9: C4 uses 4 KiB CRC windows spaced 4 KiB apart,
  // even when block_size is one. An unaligned address shifts every window.
  // readback.mjs checks the behavior against known image or erased bytes.
  async windowCrcs(relative, count) {
    requireValue(Number.isInteger(relative) && relative >= 0 && count >= 1 && count <= 16 && relative + count * SECTOR_SIZE <= FLASH_SIZE - APP_START, 'Invalid sliding CRC request.');
    const data = await this.exchange(0xc4, u32(relative, count, 1));
    requireValue(data.length === count * 2, 'Invalid sliding CRC reply length.');
    const view = new DataView(data.buffer);
    return Array.from({ length: count }, (_, index) => view.getUint16(index * 2, true));
  }
  async sectorCrc(physical) { return (await this.crcs(physical - APP_START, 1))[0]; }
  async erase(physical) { requireValue(physical >= APP_START && physical < IMAGE_SIZE && physical % SECTOR_SIZE === 0, 'Erase outside firmware area.'); await this.exchange(0xc2, u32(physical - APP_START, 2)); }
  async write(physical, offset, bytes) {
    requireValue(physical >= APP_START && physical < IMAGE_SIZE, 'Write outside firmware area.');
    await this.#writeChunk(physical, offset, bytes);
  }
  async writeAprsStage(physical, offset, bytes) {
    requireValue(physical >= APRS_STAGE_START && physical < APRS_STAGE_END, 'Write outside APRS staging area.');
    await this.#writeChunk(physical, offset, bytes);
  }
  async writeFarFirmware(physical, offset, bytes) {
    requireValue(physical >= 0xea000 && physical < RESIDENT_END, 'Write outside far firmware area.');
    await this.#writeChunk(physical, offset, bytes);
  }
  async writeSmartBeaconResident(physical, offset, bytes) {
    requireValue(physical >= RESIDENT_START && physical < RESIDENT_END, 'Write outside SmartBeacon resident area.');
    await this.#writeChunk(physical, offset, bytes);
  }
  async #writeChunk(physical, offset, bytes) {
    requireValue(physical % SECTOR_SIZE === 0 && Number.isInteger(offset) && offset >= 0 && offset + bytes.length <= SECTOR_SIZE && bytes.length >= 1 && bytes.length <= 40, 'Invalid sector write.');
    const body = new Uint8Array(8 + bytes.length);
    body.set(u32(physical - APP_START + offset, bytes.length)); body.set(bytes, 8);
    await this.exchange(0xc3, body);
  }
}

export function expectedCrcs(image) {
  const result = [];
  for (let physical = APP_START; physical < FLASH_SIZE; physical += SECTOR_SIZE) {
    result.push(physical < image.length ? crc16(image.slice(physical, physical + SECTOR_SIZE)) : null);
  }
  return result;
}

export async function scanRadio(hid, onProgress = () => {}) {
  const result = [];
  for (let relative = 0; relative < FLASH_SIZE - APP_START; relative += SECTOR_SIZE * 16) {
    const count = Math.min(16, (FLASH_SIZE - APP_START - relative) / SECTOR_SIZE);
    result.push(...await hid.crcs(relative, count));
    onProgress(result.length, (FLASH_SIZE - APP_START) / SECTOR_SIZE);
  }
  return result;
}

// `known` lists other exact images (earlier H9 Toolbox builds) whose sectors
// the radio may hold instead of the backup's or target's; their sectors are
// written too.
export function planUpdate(current, backup, target, resumeSector = null, known = []) {
  const original = expectedCrcs(backup), desired = expectedCrcs(target), changed = [];
  const others = known.map(expectedCrcs);
  requireValue(current.length === original.length, 'Incomplete radio CRC scan.');
  for (let index = 0; index < current.length; index++) {
    const physical = APP_START + index * SECTOR_SIZE;
    if (physical >= IMAGE_SIZE) continue; // HID cannot back up or verify retained VM bytes.
    const before = backup.subarray(physical, physical + SECTOR_SIZE);
    const after = target.subarray(physical, physical + SECTOR_SIZE);
    const otherDiffers = known.some(image => !same(before, image.subarray(physical, physical + SECTOR_SIZE)));
    if (!same(before, after) || otherDiffers) {
      const collision = (!same(before, after) && original[index] === desired[index]) ||
        known.some((image, k) => !same(after, image.subarray(physical, physical + SECTOR_SIZE)) && others[k][index] === desired[index]) ||
        known.some((image, k) => !same(before, image.subarray(physical, physical + SECTOR_SIZE)) && others[k][index] === original[index]);
      requireValue(!collision, `CRC collision at 0x${physical.toString(16)}; HID cannot verify this sector.`);
      changed.push(physical);
    }
    if (current[index] !== original[index] && current[index] !== desired[index] &&
        !others.some(crcs => crcs[index] === current[index]) && physical !== resumeSector) {
      throw new Error(`Radio differs from the supplied backup at 0x${physical.toString(16)}. No writes allowed.`);
    }
  }
  return changed.sort((a, b) => b - a);
}

export async function writeSector(hid, physical, target) {
  const sector = target.slice(physical, physical + SECTOR_SIZE);
  await hid.erase(physical);
  requireValue(await hid.sectorCrc(physical) === crc16(new Uint8Array(SECTOR_SIZE).fill(0xff)), `Erase verification failed at 0x${physical.toString(16)}.`);
  const ranges = physical === APP_START ? [[32, SECTOR_SIZE], [0, 32]] : [[0, SECTOR_SIZE]];
  for (const [start, end] of ranges) for (let offset = start; offset < end; offset += 40) {
    const part = sector.slice(offset, Math.min(offset + 40, end));
    if (!part.every(value => value === 0xff)) await hid.write(physical, offset, part);
  }
  requireValue(await hid.sectorCrc(physical) === crc16(sector), `Write verification failed at 0x${physical.toString(16)}.`);
}
