import { type File, FileMode } from "expo-file-system";
import { inflateSync, strFromU8, Zip, ZipPassThrough } from "fflate";

/** Writes a zip one file at a time, so that hundreds of photos never sit in memory together. */
export async function writeZip(
  to: File,
  files: { name: string; read: () => Promise<Uint8Array> }[],
) {
  to.create({ intermediates: true, overwrite: true });
  const handle = to.open(FileMode.ReadWrite);
  try {
    let ready: Uint8Array[] = [];
    let problem: Error | undefined;
    const zip = new Zip((error, bytes) => {
      if (error) problem = error;
      else ready.push(bytes);
    });
    const flush = async () => {
      if (problem) throw problem;
      const batch = ready;
      ready = [];
      for (const bytes of batch) await handle.writeBytes(bytes);
    };
    for (const { name, read } of files) {
      const bytes = await read();
      // Photos are already compressed, so squeezing them again would only take time.
      const entry = new ZipPassThrough(name);
      zip.add(entry);
      entry.push(bytes, true);
      await flush();
    }
    zip.end();
    await flush();
  } finally {
    handle.close();
  }
}

type Entry = { method: number; crc: number; packed: number; size: number; at: number };

// Far more than one photo or a lifetime of visits needs. A made-up file can't use up the memory.
const largest = 50 * 1024 * 1024;

const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value;
});

/** The checksum a zip keeps for each file. fflate writes it, but doesn't check it. */
function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (let at = 0; at < bytes.length; at += 1) {
    crc = crcTable[(crc ^ bytes[at]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Opens a zip and reads files from it by name. It also reads one that a computer unpacked and
 * zipped again.
 */
export async function openZip(file: File) {
  const handle = file.open(FileMode.ReadOnly);
  const readAt = async (at: number, length: number) => {
    handle.offset = at;
    const bytes = await handle.readBytes(length);
    if (bytes.length < length) throw new Error("The zip stops too early");
    return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  };
  const bytesOf = (view: DataView, at = 0, length = view.byteLength - at) =>
    new Uint8Array(view.buffer, view.byteOffset + at, length);

  const readEntries = async () => {
    // The list of files is at the end, after which there can only be a comment of up to 64 KB.
    const size = handle.size ?? 0;
    const tail = await readAt(Math.max(0, size - 65_557), Math.min(size, 65_557));
    let end = tail.byteLength - 22;
    while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end -= 1;
    if (end < 0) throw new Error("Not a zip");
    const list = await readAt(tail.getUint32(end + 16, true), tail.getUint32(end + 12, true));
    const entries = new Map<string, Entry>();
    for (let at = 0; at + 46 <= list.byteLength;) {
      if (list.getUint32(at, true) !== 0x02014b50) throw new Error("The zip's list is damaged");
      const nameLength = list.getUint16(at + 28, true);
      entries.set(strFromU8(bytesOf(list, at + 46, nameLength)), {
        method: list.getUint16(at + 10, true),
        crc: list.getUint32(at + 16, true),
        packed: list.getUint32(at + 20, true),
        size: list.getUint32(at + 24, true),
        at: list.getUint32(at + 42, true),
      });
      at += 46 + nameLength + list.getUint16(at + 30, true) + list.getUint16(at + 32, true);
    }
    return entries;
  };

  try {
    const entries = await readEntries();
    return {
      names: [...entries.keys()],
      read: async (name: string) => {
        const entry = entries.get(name);
        if (!entry) return undefined;
        if (entry.size > largest || entry.packed > largest) throw new Error("Too big");
        const header = await readAt(entry.at, 30);
        const start = entry.at + 30 + header.getUint16(26, true) + header.getUint16(28, true);
        const packed = bytesOf(await readAt(start, entry.packed));
        if (entry.method !== 0 && entry.method !== 8) {
          throw new Error("Packed in a way we can't read");
        }
        const bytes =
          entry.method === 0 ? packed : inflateSync(packed, { out: new Uint8Array(entry.size) });
        if (bytes.length !== entry.size || crc32(bytes) !== entry.crc) {
          throw new Error("Damaged");
        }
        return bytes;
      },
      close: () => handle.close(),
    };
  } catch (error) {
    handle.close();
    throw error;
  }
}
