import { identifyFirmware } from './version.mjs';
import { CONFIG_SIZE, validConfig } from './config.mjs';
import { APP_START, FLASH_SIZE, H9Hid, IMAGE_SIZE, scanRadio, sha256 } from '../firmware-update/firmware.mjs';
import { FAR_START, FAR_END } from '../firmware-update/far-region.mjs';
import { BackupStoppedError, createHidArchive, loadHidArchive, readAccessibleFlash } from '../firmware-update/readback.mjs';

// Fail closed at the transport boundary, even if the shared installer changes.
export class DiagnosticHid extends H9Hid {
  async exchange(command, body) {
    if (command !== 0xc0 && command !== 0xc4) throw new Error('This page only reads the radio.');
    return super.exchange(command, body);
  }
}

export async function captureBackup(hid, progress, cancelled) {
  const scan = await scanRadio(hid, () => {
    if (cancelled()) throw new BackupStoppedError();
  });
  // No catalog or stock seed. Capture even a radio with an unknown application.
  const { accessible, method } = await readAccessibleFlash(hid, scan, [], progress, cancelled);
  if (cancelled()) throw new BackupStoppedError();
  return createHidArchive(accessible, method);
}

export async function prepareFiles(privateArchive) {
  // A blank placeholder occupies the inaccessible boot range for the parser only.
  const target = new Uint8Array(IMAGE_SIZE);
  const { accessible, image } = await loadHidArchive(privateArchive, target);
  if (accessible.length !== FLASH_SIZE - APP_START) throw new Error('Choose a full diagnostic .h9hid backup.');
  const fullHash = await sha256(privateArchive);
  const versions = identifyFirmware(image);
  if (!versions) return { fullHash, firmware: null };

  // Rebuild the shareable archive from an allowlist. Never forward the original
  // file, input metadata, settings VM or final device-data sectors.
  const main = accessible.slice(0, IMAGE_SIZE - APP_START);
  const far = accessible.slice(FAR_START - APP_START, FAR_END - APP_START);
  const firmware = await createHidArchive(main, 'diagnostic-firmware', far);
  await loadHidArchive(firmware, target);
  return { fullHash, ...versions, firmware, firmwareHash: await sha256(firmware) };
}

// Use the stock clone protocol on both stock and Toolbox. Never probe the
// resource service, change a bank or write settings during diagnostics.
export async function readConfig(radio, progress = () => {}) {
  const image = new Uint8Array(CONFIG_SIZE);
  try {
    image.set(await radio.enterProgramming());
    if (!validConfig(image)) throw new Error('Unexpected radio identity.');
    for (let offset = 8; offset < image.length; offset += 32) {
      const block = await radio.readBlock(offset - 8);
      if (block.length !== 32) throw new Error('Incomplete settings block.');
      image.set(block, offset);
      progress((offset + 32 - 8) / (image.length - 8));
    }
    return image;
  } finally {
    await radio.leaveProgramming();
  }
}

// A previously granted serial port can reappear after the HID restart.
// Never silently read a port that was already present or pick between radios.
export const serialFilter = { usbVendorId: 0x4c4a, usbProductId: 0x4155 };
export async function returningPort(serial, before, wait = ms => new Promise(resolve => setTimeout(resolve, ms))) {
  for (let attempt = 0; attempt < 10; attempt++) {
    await wait(500);
    const ports = (await serial.getPorts()).filter(port => {
      const info = port.getInfo();
      return info.usbVendorId === serialFilter.usbVendorId && info.usbProductId === serialFilter.usbProductId;
    });
    if (ports.length > 1) return null;
    if (ports.length === 1 && !before.includes(ports[0])) {
      await wait(1000); // Give the clone handler time to start after enumeration.
      return ports[0];
    }
  }
  return null;
}
