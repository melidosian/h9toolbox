// Offline bench adapter for the existing resource service. Never claim another
// pack's allocation. A different pack requires a separate backup and removal.
import { SLOTS, readDirectory, parseDirectory, uploadPack, sha256 } from '../../../dist/doom/upload.mjs';
import { crc16 } from '../../../dist/boot-logo/resource.mjs';

const slot = SLOTS.game;
const name = 'H9 speech v1';
const page = 260;
export function validateVoicePack(bytes) {
  if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length % page ||
      bytes.length > slot.areas[0].end - slot.areas[0].start) throw Error('Invalid voice pack length');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const word = n => view.getUint16(n,true);
  const count = word(14), first = word(16);
  const magic = new TextDecoder().decode(bytes.subarray(4,12));
  const v2 = magic === 'H9SAY002';
  if ((!v2 && magic !== 'H9SAY001') || word(12) !== 11025 ||
      !count || count > 4096 || first !== 1 + Math.ceil(count/4) + (v2 ? 797 : 0) ||
      ![1,2].includes(word(18)) || first*page >= bytes.length) throw Error('Invalid speech header');
  for (let i = 0; i < bytes.length; i += page)
    if (word(i) !== i/page || word(i+2) !== crc16(bytes.subarray(i+4,i+page))) throw Error('Damaged voice page');
  if (v2) {
    for(let i=0;i<26;i++)if(word(20+2*i)>=25504)throw Error('Invalid pronunciation root');
    for(let i=0;i<25504;i++){
      const off=(first-797+(i>>5))*page+4+(i%32)*8;
      const pos=bytes[off],a=word(off+2),b=word(off+4);
      if(pos ? (pos>6||a>=25504||b>=25504) : (b ? a<first||(a+b)*page>bytes.length : a!==0))
        throw Error('Invalid pronunciation record');
    }
  }
  let prev = '';
  for (let i = 0; i < count; i++) {
    const off = (1 + (i >> 2))*page + 4 + (i%4)*64;
    const field = bytes.subarray(off,off+32);
    const token = new TextDecoder().decode(field.subarray(0,field.indexOf(0)));
    if (field.indexOf(0)<1 || !/^[A-Z0-9@+./%&-]+$/.test(token) || token <= prev)
      throw Error('Invalid voice dictionary');
    prev = token;
    for (let j=off+32; j<off+64; j+=4) {
      const start = word(j), length = word(j+2);
      if (j>off+32 && !length) break;
      if (!length || start<first || (start+length)*page > bytes.length) throw Error('Invalid clip range');
    }
  }
  return count;
}

export async function installVoicePack(radio, bytes, onProgress) {
  const pack = Uint8Array.from(bytes);
  validateVoicePack(pack);
  const header = await readDirectory(radio,slot);
  if (header.some(b => b !== 255)) {
    const dir = parseDirectory(header);
    const digest = await sha256(pack);
    if (!dir || dir.name !== name || dir.length !== pack.length || dir.segments.length !== 1 ||
        dir.segments[0].address !== slot.areas[0].start ||
        dir.segments[0].length !== pack.length || !digest.every((x,i) => dir.sha256[i] === x))
      throw Error('Game slot occupied or unreadable. Stop without replacing any data.');
  }
  return uploadPack(radio,pack,{slot,name,onProgress});
}
