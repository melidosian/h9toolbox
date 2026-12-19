import { DiagnosticHid, captureBackup, prepareFiles } from './backup.mjs';
import { FLASH_SIZE, APP_START } from '../firmware-update/firmware.mjs';

const $ = id => document.getElementById(id);
const endpoint = '/api/diagnostic-backup';
const supported = window.isSecureContext && typeof navigator.hid?.requestDevice === 'function';
const filter = { vendorId: 0x4c4a, productId: 0x4155, usagePage: 0xff00, usage: 1 };
let busy = false, cancelled = false, firmwareFile, firmwareHash;

function message(text, error = false, panel = $('status')) {
  panel.hidden = false;
  panel.textContent = text;
  panel.classList.toggle('error-status', error);
}
function setBusy(value) {
  busy = value;
  $('start').disabled = busy || !supported;
  $('file').disabled = busy;
}
setBusy(false);
if (!supported) message('Open this page in desktop Chrome or Edge over HTTPS to connect by USB.', true);
window.addEventListener('beforeunload', event => {
  if (busy) { event.preventDefault(); event.returnValue = true; }
});

function downloadLink(id, file) {
  $(id).href = URL.createObjectURL(file);
  $(id).download = file.name;
}

async function showFiles(archive, fromRadio) {
  const files = await prepareFiles(archive);
  if (cancelled) throw new Error('Backup cancelled. No changes were made.');
  const makeFile = (data, kind, hash) => new File([data], `TD-H9-${kind}-${hash.slice(0, 12)}.h9hid`, { type: 'application/octet-stream' });
  downloadLink('save', makeFile(archive, 'PRIVATE', files.fullHash));
  $('fullHash').textContent = files.fullHash;
  $('setup').hidden = true;
  $('result').hidden = false;
  $('restart').hidden = !fromRadio;
  $('done').focus();
  if (fromRadio) $('save').click();
  if (!files.firmware) { $('unknown').hidden = false; return; }
  firmwareHash = files.firmwareHash;
  firmwareFile = makeFile(files.firmware, 'firmware', firmwareHash);
  downloadLink('copy', firmwareFile);
  $('firmwareHash').textContent = firmwareHash;
  $('sharing').hidden = false;
  $('share').hidden = !navigator.canShare?.({ files: [firmwareFile] });
  // Capability check only. The only POST lives in the consented click handler.
  try {
    const response = await fetch(endpoint, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000) });
    if (response.ok && (await response.json()).enabled === true) {
      $('consent').checked = false;
      $('inbox').hidden = false;
      $('manual').hidden = true;
    }
  } catch { /* Static hosting and offline backups still support downloads. */ }
}

$('file').onchange = async () => {
  const file = $('file').files[0];
  if (!file || busy) return;
  setBusy(true);
  cancelled = false;
  try {
    if (file.size > FLASH_SIZE - APP_START + 4107) throw new Error('Choose a full diagnostic .h9hid backup.');
    await showFiles(new Uint8Array(await file.arrayBuffer()), false);
  } catch (error) { message(error.message, true); }
  finally { $('file').value = ''; setBusy(false); }
};

$('cancel').onclick = () => {
  cancelled = true;
  $('cancel').disabled = true;
  message('Stopping after the current USB reply…');
};

$('start').onclick = async () => {
  if (busy || !supported) return;
  setBusy(true);
  cancelled = false;
  let device, wakeLock, archive;
  try {
    message('Choose the JieLi device in the USB picker.');
    [device] = await navigator.hid.requestDevice({ filters: [filter] });
    if (!device) throw new Error('No radio selected. Check the USB cable and try PTT + 2 again.');
    if (!device.collections.some(c => c.usagePage === filter.usagePage && c.usage === filter.usage &&
        c.inputReports.some(r => r.reportId === 0) && c.outputReports.some(r => r.reportId === 0)))
      throw new Error('Unexpected USB device. Select a TD-H9 in update mode.');
    await device.open();
    const hid = new DiagnosticHid(device);
    await hid.initialize();
    wakeLock = await navigator.wakeLock?.request('screen').catch(() => null);
    $('cancel').hidden = false;
    $('cancel').disabled = false;
    $('progress').value = 0;
    $('timing').textContent = 'Scanning flash…';
    $('meter').hidden = false;
    message('Reading the radio. Keep it connected and leave this tab open.');
    const start = performance.now();
    archive = await captureBackup(hid, (done, total) => {
      const ratio = done / total;
      const remaining = Math.ceil((performance.now() - start) / 60000 * (1 - ratio) / ratio);
      $('progress').value = ratio;
      $('timing').textContent = done === total ? 'Verifying backup…' :
        `${Math.floor(ratio * 100)}% read · About ${Math.max(1, remaining)} min left`;
    }, () => cancelled);
  } catch (error) {
    message(cancelled ? 'Backup cancelled. No changes were made.' :
      `${error.message} No changes were made. Check the connection and start again.`, !cancelled);
  } finally {
    $('meter').hidden = $('cancel').hidden = true;
    if (device?.opened) await device.close().catch(() => {});
    await wakeLock?.release().catch(() => {});
  }
  try {
    if (archive) await showFiles(archive, true);
  } catch (error) { message(error.message, true); }
  finally { setBusy(false); }
};

$('share').onclick = async () => {
  try { await navigator.share({ files: [firmwareFile] }); }
  catch (error) {
    if (error.name !== 'AbortError') message('Download the firmware copy and send it privately.', true, $('receipt'));
  }
};

$('consent').onchange = () => { $('upload').disabled = !$('consent').checked; };
$('upload').onclick = async () => {
  if (!firmwareFile || $('inbox').hidden || !$('consent').checked || $('upload').disabled) return;
  $('consent').disabled = $('upload').disabled = true;
  message('Sending firmware copy…', false, $('receipt'));
  try {
    const response = await fetch(endpoint, {
      method: 'POST', body: firmwareFile, redirect: 'error', signal: AbortSignal.timeout(60000),
      headers: { 'X-Firmware-SHA256': firmwareHash }
    });
    if (response.status !== 201 || (await response.json()).sha256 !== firmwareHash) throw new Error();
    $('inbox').hidden = true;
    message(`Upload confirmed. Send the maintainer reference ${firmwareHash.slice(0, 12)} and the version shown in Radio Info.`, false, $('receipt'));
  } catch {
    $('consent').disabled = $('upload').disabled = false;
    message('Upload unconfirmed. Retry or download the firmware copy and send it privately.', true, $('receipt'));
  }
};
