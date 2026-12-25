import { type File, FileMode } from "expo-file-system";

const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value;
});

/** The checksum a zip keeps for each file. */
function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (let at = 0; at < bytes.length; at += 1) {
    crc = crcTable[(crc ^ bytes[at]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Numbers as a zip writes them, each with how many bytes it takes. */
function header(...fields: [value: number, size: 2 | 4][]) {
  const view = new DataView(new ArrayBuffer(fields.reduce((sum, [, size]) => sum + size, 0)));
  let at = 0;
  for (const [value, size] of fields) {
    if (size === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
    at += size;
  }
  return new Uint8Array(view.buffer);
}

/** A zip's day and time, to the nearest two seconds. */
const timeOf = (now: Date) => ({
  time: (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1),
  day: ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate(),
});

/**
 * Writes a zip one file at a time, so that hundreds of photos never sit in memory together. Nothing
 * is squeezed: photos already are, and the rest is small beside them.
 */
export async function writeZip(
  to: File,
  fill: (add: (name: string, bytes: Uint8Array) => Promise<void>) => Promise<void>,
) {
  to.create({ intermediates: true, overwrite: true });
  const handle = to.open(FileMode.ReadWrite);
  const { time, day } = timeOf(new Date());
  /** What the list at the end says about each file. */
  const list: Uint8Array[] = [];
  let count = 0;
  let size = 0;
  const write = async (bytes: Uint8Array) => {
    // This kind of zip can't point any further, and would be damaged.
    if (size + bytes.length > 0xffffffff) throw new Error("Too big for a zip");
    await handle.writeBytes(bytes);
    size += bytes.length;
  };
  try {
    await fill(async (name, bytes) => {
      if (count === 0xffff) throw new Error("Too many files for a zip");
      const path = new TextEncoder().encode(name);
      const start = size;
      // The 0x0800 says that names are in UTF-8.
      const about: Parameters<typeof header> = [
        [20, 2],
        [0x0800, 2],
        [0, 2],
        [time, 2],
        [day, 2],
        [crc32(bytes), 4],
        [bytes.length, 4],
        [bytes.length, 4],
        [path.length, 2],
        [0, 2],
      ];
      await write(header([0x04034b50, 4], ...about));
      await write(path);
      await write(bytes);
      list.push(
        header([0x02014b50, 4], [20, 2], ...about, [0, 2], [0, 2], [0, 2], [0, 4], [start, 4]),
        path,
      );
      count += 1;
    });
    const start = size;
    for (const bytes of list) await write(bytes);
    await write(
      header(
        [0x06054b50, 4],
        [0, 2],
        [0, 2],
        [count, 2],
        [count, 2],
        [size - start, 4],
        [start, 4],
        [0, 2],
      ),
    );
  } finally {
    handle.close();
  }
}
