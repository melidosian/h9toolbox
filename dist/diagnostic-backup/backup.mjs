import { APP_START, FLASH_SIZE, H9Hid, IMAGE_SIZE, looksLikeH9, scanRadio, sha256 } from '../firmware-update/firmware.mjs';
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
  if (!looksLikeH9(image)) return { fullHash, firmware: null };

  // Rebuild the shareable archive from an allowlist. Never forward the original
  // file, input metadata, settings VM or final device-data sectors.
  const main = accessible.slice(0, IMAGE_SIZE - APP_START);
  const far = accessible.slice(FAR_START - APP_START, FAR_END - APP_START);
  const firmware = await createHidArchive(main, 'diagnostic-firmware', far);
  await loadHidArchive(firmware, target);
  return { fullHash, firmware, firmwareHash: await sha256(firmware) };
}
