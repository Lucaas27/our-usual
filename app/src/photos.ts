import { Directory, File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { db } from "./db";

export const maxPhotos = 6;

// Sharp across the full width of an iPhone, at a few hundred kilobytes each.
const longestSide = 1600;

const folder = () => new Directory(Paths.document, "photos");

/** The database keeps only the file's name, because iOS moves the folder when the app updates. */
export const photoUri = (name: string) => new File(folder(), name).uri;

export function deletePhoto(uri: string) {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch (error) {
    // Whatever is left is cleared the next time the app starts.
    console.error(error);
  }
}

/**
 * Makes a small copy of a photo, then deletes the one it was given. The copy is drawn again from
 * the picture alone, so where and when it was taken, and on what, are left behind.
 */
export async function preparePhoto(original: string, side = longestSide) {
  try {
    const context = ImageManipulator.manipulate(original, {
      maxWidth: side,
      maxHeight: side,
    });
    const image = await context.renderAsync();
    const { uri } = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
    context.release();
    image.release();
    return uri;
  } finally {
    deletePhoto(original);
  }
}

/** Puts a photo from a saved copy or an account in beside the visits. */
export async function writePhoto(name: string, bytes: Uint8Array) {
  folder().create({ intermediates: true, idempotent: true });
  await new File(folder(), name).write(bytes);
}

/** Copies prepared photos in beside the visits, then saves. If either fails, the copies go too. */
export function keepPhotos(uris: string[], save: (names: string[]) => void) {
  const copies = uris.map((uri) => new File(folder(), new File(uri).name));
  // Only these may be deleted. A file that was already there belongs to a saved visit.
  const made: File[] = [];
  try {
    if (uris.length > 0) folder().create({ intermediates: true, idempotent: true });
    copies.forEach((copy, index) => {
      new File(uris[index]!).copySync(copy);
      made.push(copy);
    });
    save(copies.map(({ name }) => name));
  } catch (error) {
    for (const { uri } of made) deletePhoto(uri);
    throw error;
  }
}

/**
 * Clears the originals the phone copied for us. When it can't read one of several, it gives us
 * none of their addresses, though the copies are there with their location inside.
 */
export function clearOriginals() {
  clearCache("ImagePicker");
}

/** Where a copy of everything waits while it is being shared. */
export const copiesFolder = "copies";
export const clearCopies = () => clearCache(copiesFolder);

function clearCache(name: string) {
  try {
    const drafts = new Directory(Paths.cache, name);
    if (drafts.exists) drafts.delete();
  } catch (error) {
    console.error(error);
  }
}

/** Clears files left behind if the app was closed while a visit was being logged. */
export function clearLeftoverPhotos() {
  try {
    const saved = new Set(
      db.getAllSync<{ file: string }>("SELECT file FROM photos").map(({ file }) => file),
    );
    if (folder().exists) {
      for (const item of folder().list()) if (!saved.has(item.name)) item.delete();
    }
  } catch (error) {
    console.error(error);
  }
  clearCache("ImagePicker");
  clearCache("ImageManipulator");
  clearCopies();
}
