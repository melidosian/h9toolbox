import { decodeH9Application } from '../firmware-update/firmware.mjs?v=diagnostic-version';

// The Radio Info string moves between releases. Match its neighbours in the
// display text table to exclude unrelated hardware and component versions.
function radioInfoVersion(app) {
  let version = null;
  for (let i = app.indexOf(0x56); i !== -1; i = app.indexOf(0x56, i + 1)) {
    if (i < 8 || app[i - 1] !== 0) continue;
    const field = String.fromCharCode(...app.subarray(i - 8, i + 24));
    const match = /^(?:%\.6s-%d|\/A=%06d)\0V(\d{1,3}\.\d{1,3}\.\d{1,3})\0Waiting\0/.exec(field);
    if (!match) continue;
    if (version && version !== match[1]) return null;
    version = match[1];
  }
  return version;
}

// module-loader/src/stub.s, ml_api. Toolbox retains the vendor Radio Info
// string, but its own version is the little-endian 0xRRMMmmpp at offset 24.
function loaderVersion(app) {
  const view = new DataView(app.buffer, app.byteOffset, app.byteLength);
  const word = offset => view.getUint32(offset, true);
  for (let i = app.indexOf(0x48); i !== -1 && i + 28 <= app.length; i = app.indexOf(0x48, i + 1)) {
    if (word(i) !== 0x50413948 || word(i + 4) < 2 || word(i + 4) > 255 ||
        word(i + 8) !== 0xcc1000 || word(i + 12) !== 0x29f00 || word(i + 16) !== 0x2000) continue;
    const value = word(i + 24);
    if (!value || value === 0xffffffff) return null;
    const [patch, minor, major, rc] = app.subarray(i + 24, i + 28);
    return `${major}.${minor}.${patch}` + (rc ? `-rc.${rc}` : '');
  }
  return null;
}

// A missing version never prevents backup. Only an unrecognized model
// disables creation of the shareable firmware copy.
export function identifyFirmware(image) {
  const app = decodeH9Application(image);
  return app && { baseVersion: radioInfoVersion(app), toolboxVersion: loaderVersion(app) };
}
