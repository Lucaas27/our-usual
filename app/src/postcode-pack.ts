// How the postcodes that come with the app are packed: 1.7 million in about 4 MB. `place-data/`
// packs them and runs this file in Node, so it must not import anything.
//
// The file starts with how many sectors it has, "M4 5" being one, and then a record for each, in
// order. A record has the sector's name, where its block starts, and the box around its postcodes.
// A block has one bit for each postcode the sector could have, then two bytes for each it does
// have: how far along and up the box it is.

/** Royal Mail never uses the others in the second half, because they are easy to misread. */
export const unitLetters = "ABDEFGHJLNPQRSTUWXYZ";
export const bitmapBytes = 50;
export const headerBytes = 4;
export const recordBytes = 25;

/** "M4" and "5" make "M4  5", so that every name is as long. */
export const sectorName = (district: string, digit: string) => district.padEnd(4) + digit;

/** Which bit is for the postcode's last two letters, or -1 if there can't be one. */
export function unitAt(letters: string) {
  const [first, second] = [...letters].map((letter) => unitLetters.indexOf(letter));
  if (first === undefined || second === undefined || first < 0 || second < 0) return -1;
  return first * unitLetters.length + second;
}

/** Where a postcode is, such as "M4" and "5JA", or nothing if there is no such postcode. */
export function findInPack(pack: Uint8Array, district: string, rest: string) {
  const view = new DataView(pack.buffer, pack.byteOffset, pack.byteLength);
  const wanted = sectorName(district, rest.slice(0, 1));
  const unit = unitAt(rest.slice(1));
  if (unit < 0) return undefined;
  let low = 0;
  let high = view.getUint32(0) - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const at = headerBytes + middle * recordBytes;
    const name = String.fromCharCode(...pack.subarray(at, at + 5));
    if (name < wanted) low = middle + 1;
    else if (name > wanted) high = middle - 1;
    else {
      const block = view.getUint32(at + 5);
      const has = (bit: number) => ((pack[block + (bit >> 3)]! >> (bit & 7)) & 1) === 1;
      if (!has(unit)) return undefined;
      let before = 0;
      for (let bit = 0; bit < unit; bit += 1) if (has(bit)) before += 1;
      const point = block + bitmapBytes + before * 2;
      return {
        longitude: view.getFloat32(at + 9) + (pack[point]! / 255) * view.getFloat32(at + 17),
        latitude: view.getFloat32(at + 13) + (pack[point + 1]! / 255) * view.getFloat32(at + 21),
      };
    }
  }
  return undefined;
}
