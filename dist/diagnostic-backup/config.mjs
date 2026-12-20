// A paired upload is the canonical firmware copy followed by one fixed-size
// programmer .img. The private HID archive is never part of either format.
export const PAIRED_TYPE = 'application/vnd.h9toolbox.diagnostic';
export const CONFIG_SIZE = 8 + 0x3140;
const identity = [0x54, 0x44, 0x48, 0x39, 0xff, 0xff, 0xff];

export function validConfig(image) {
  return image.length === CONFIG_SIZE && identity.every((b, i) => image[i] === b)
    && [0x4e, 0x48, 0x47].includes(image[7]);
}
