import { DiagnosticHid, captureBackup, prepareFiles, readConfig, returningPort, serialFilter } from './backup.mjs?v=version';
import { PAIRED_TYPE } from './config.mjs';
import { openUsbPort } from '../boot-logo/radio.mjs?v=diagnostic-settings';
import { FLASH_SIZE, APP_START, sha256 } from '../firmware-update/firmware.mjs';

const $ = id => document.getElementById(id);
const endpoint = '/api/diagnostic-backup';
const supported = window.isSecureContext && typeof navigator.hid?.requestDevice === 'function';
const filter = { vendorId: 0x4c4a, productId: 0x4155, usagePage: 0xff00, usage: 1 };
const serial = navigator.serial;
let busy = false, cancelled = false, firmwareFile, firmwareHash, settingsFile, settingsHash;
let inboxEnabled = false;

function message(text, error = false, panel = $('status')) {
  panel.hidden = false;
  panel.textContent = text;
  panel.classList.toggle('error-status', error);
}
function setBusy(value) {
  busy = value;
  $('start').disabled = busy || !supported;
  $('file').disabled = busy;
  $('readSettings').disabled = busy;
  $('consent').disabled = $('includeSettings').disabled = busy;
  $('upload').disabled = busy || !$('consent').checked;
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
  const { baseVersion, toolboxVersion } = files;
  const version = toolboxVersion || baseVersion;
  const base = baseVersion ? `v${baseVersion}` : 'Unknown';
  $('detectedVersion').textContent = toolboxVersion ? `H9 Toolbox v${toolboxVersion} · Base ${base}` : base;
  const suffix = version ? `-v${version}` : '';
  const makeFile = (data, kind, hash) => new File([data], `TD-H9-${kind}${suffix}-${hash.slice(0, 12)}.h9hid`, { type: 'application/octet-stream' });
  downloadLink('save', makeFile(archive, 'PRIVATE', files.fullHash));
  $('fullHash').textContent = files.fullHash;
  $('setup').hidden = true;
  $('result').hidden = false;
  $('settings').hidden = false;
  $('settingsTitle').focus();
  settingsPrompt('Connect the same radio with its normal channel screen showing to read settings.');
  if (fromRadio) $('save').click();
  if (!files.firmware) { $('unknown').hidden = false; return; }
  firmwareHash = files.firmwareHash;
  firmwareFile = makeFile(files.firmware, 'firmware', firmwareHash);
  downloadLink('copy', firmwareFile);
  $('firmwareHash').textContent = firmwareHash;
  $('sharing').hidden = false;
  $('share').hidden = !navigator.canShare?.({ files: [firmwareFile] });
  void checkInbox();
}

async function checkInbox() {
  // Capability check only. The only POST lives in the consented click handler.
  try {
    const response = await fetch(endpoint, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000) });
    if (response.ok && (await response.json()).enabled === true) {
      inboxEnabled = true;
      $('consent').checked = false;
      $('inbox').hidden = false;
      $('manual').hidden = true;
    }
  } catch { /* Static hosting and offline backups still support downloads. */ }
}

function settingsPrompt(text, error = false) {
  $('readSettings').hidden = !serial;
  message(serial ? text : 'Settings require Web Serial. Reopen the private backup in desktop Chrome or Edge to finish step 2.', error, $('settingsStatus'));
}

async function saveConfig(port) {
  $('readSettings').hidden = true;
  message('Reading channels and settings. Keep the USB cable connected.', false, $('settingsStatus'));
  const session = await openUsbPort(port);
  const progress = $('settingsProgress');
  progress.value = 0;
  progress.hidden = false;
  let image;
  try {
    image = await readConfig(session.radio, ratio => { progress.value = ratio; });
  } finally {
    progress.hidden = true;
    await session.disconnect();
  }
  settingsHash = await sha256(image);
  settingsFile = new File([image], `TD-H9-settings-${settingsHash.slice(0, 12)}.img`, { type: 'application/octet-stream' });
  downloadLink('saveSettings', settingsFile);
  $('settingsHash').textContent = settingsHash;
  $('settingsResult').hidden = $('settingsOption').hidden = false;
  $('includeSettings').checked = $('consent').checked = false;
  if (inboxEnabled) $('inbox').hidden = false;
  message('Both reads complete. Save your settings below. You can now disconnect the radio.', false, $('settingsStatus'));
}

function settingsFailed(error) {
  const reason = error.name === 'NotFoundError' ? 'No port selected.' : error.message;
  settingsPrompt(`${reason} The firmware backup is safe. Wait for the normal channel screen and choose the same H9 to retry just the settings.`, true);
}

async function restartForConfig(hid) {
  $('readSettings').hidden = true;
  message('Firmware verified. Restarting your radio for the settings backup…', false, $('settingsStatus'));
  const before = await serial?.getPorts().catch(() => null);
  const restarted = await hid.reboot().catch(() => false);
  if (!restarted) {
    settingsPrompt('If the screen stays blank, turn the radio off and on normally without holding any buttons. Then select its USB port.', true);
    return;
  }
  if (before) {
    message('Waiting for the radio to reconnect…', false, $('settingsStatus'));
    const port = await returningPort(serial, before);
    if (port) return saveConfig(port);
  }
  settingsPrompt('When the normal channel screen appears, choose the same H9 in the USB port picker. No radio buttons needed.');
}

$('readSettings').onclick = async () => {
  if (busy || !serial || settingsFile) return;
  setBusy(true);
  try {
    const port = await serial.requestPort({ filters: [serialFilter] });
    await saveConfig(port);
  } catch (error) { settingsFailed(error); }
  finally { setBusy(false); }
};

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
  let device, wakeLock;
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
    const archive = await captureBackup(hid, (done, total) => {
      const ratio = done / total;
      const remaining = Math.ceil((performance.now() - start) / 60000 * (1 - ratio) / ratio);
      $('progress').value = ratio;
      $('timing').textContent = done === total ? 'Verifying backup…' :
        `${Math.floor(ratio * 100)}% read · About ${Math.max(1, remaining)} min left`;
    }, () => cancelled);
    await showFiles(archive, true);
    try { await restartForConfig(hid); }
    catch (error) { settingsFailed(error); }
  } catch (error) {
    message(cancelled ? 'Backup cancelled. No changes were made.' :
      `${error.message} No changes were made. Check the connection and start again.`, !cancelled);
  } finally {
    $('meter').hidden = $('cancel').hidden = true;
    if (device?.opened) await device.close().catch(() => {});
    await wakeLock?.release().catch(() => {});
    setBusy(false);
  }
};

$('share').onclick = async () => {
  try { await navigator.share({ files: [firmwareFile] }); }
  catch (error) {
    if (error.name !== 'AbortError') message('Download the firmware copy and send it privately.', true, $('receipt'));
  }
};

$('includeSettings').onchange = () => {
  $('upload').textContent = $('includeSettings').checked ? 'Upload firmware and settings' : 'Upload firmware copy';
};
$('consent').onchange = () => { $('upload').disabled = busy || !$('consent').checked; };
$('upload').onclick = async () => {
  if (busy || !firmwareFile || $('inbox').hidden || !$('consent').checked || $('upload').disabled) return;
  const paired = settingsFile && $('includeSettings').checked;
  const headers = { 'X-Firmware-SHA256': firmwareHash };
  if (paired) headers['X-Settings-SHA256'] = settingsHash;
  const body = paired ? new Blob([firmwareFile, settingsFile], { type: PAIRED_TYPE }) : firmwareFile;
  setBusy(true);
  message(paired ? 'Sending firmware and settings…' : 'Sending firmware copy…', false, $('receipt'));
  try {
    const response = await fetch(endpoint, {
      method: 'POST', body, headers, redirect: 'error', signal: AbortSignal.timeout(60000)
    });
    const receipt = await response.json();
    if (response.status !== 201 || receipt.sha256 !== firmwareHash ||
        (paired && receipt.settingsSha256 !== settingsHash)) throw new Error();
    $('inbox').hidden = true;
    const reference = firmwareHash.slice(0, 12) + (paired ? '/' + settingsHash.slice(0, 12) : '');
    message(`Upload confirmed (${paired ? 'firmware and settings' : 'firmware only'}). Send the H9 Toolbox developers reference ${reference}.`, false, $('receipt'));
  } catch {
    message('Upload unconfirmed. Retry or download the files and send them privately.', true, $('receipt'));
  } finally { setBusy(false); }
};
