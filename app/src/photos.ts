import { Directory, File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { db, newId } from "./db";
import { readDraft } from "./draft";

export const maxPhotos = 6;

// Sharp across the full width of an iPhone, at a few hundred kilobytes each.
const longestSide = 1600;

const folder = () => new Directory(Paths.document, "photos");

/** The database keeps only the file's name, because iOS moves the folder when the app updates. */
export const photoUri = (name: string) => new File(folder(), name).uri;

/**
 * Says which photos are on this phone, for asking about many at once. A new phone has no folder for
 * them yet, and then there is no need to look for each of thousands.
 */
export function photoFinder() {
  if (!folder().exists) return () => false;
  return (name: string) => new File(photoUri(name)).exists;
}

/** Where the small copies wait until their visit is saved. */
const drafts = () => new Directory(Paths.cache, "ImageManipulator");
export const draftPhotoName = (uri: string) => new File(uri).name;
/** Those that are still there. iOS may clear that folder when the phone is full. */
export const draftPhotoUris = (names: string[]) =>
  names
    .map((name) => new File(drafts(), name))
    .filter((file) => file.exists)
    .map(({ uri }) => uri);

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
    })
      // A turn by nothing, because it always draws the photo again. Without one, a small photo keeps
      // the thumbnail inside it, which can show what someone had cropped away.
      .rotate(0);
    const image = await context.renderAsync();
    const { uri } = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
    context.release();
    image.release();
    return uri;
  } finally {
    deletePhoto(original);
  }
}

/** Puts a photo from an account in beside the visits. */
export async function writePhoto(name: string, bytes: Uint8Array) {
  folder().create({ intermediates: true, idempotent: true });
  await new File(folder(), name).write(bytes);
}

/**
 * Copies prepared photos in beside the visits, then saves. If either fails, the copies go too. We
 * name them, because the account takes only names of a certain form.
 */
export function keepPhotos(uris: string[], save: (names: string[]) => void) {
  const copies = uris.map(() => new File(folder(), `${newId()}.jpg`));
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
 * none of their addresses, though the copies are there with their location inside. For a photo that
 * is cropped, iOS also leaves the whole original in its own temporary folder, and never says so.
 */
export function clearOriginals() {
  clearCache("ImagePicker");
  try {
    const temporary = new Directory(Paths.cache, "..", "..", "tmp");
    if (!temporary.exists) return;
    // Only those named as iOS names them. Other things of the phone's are there too.
    for (const item of temporary.list()) if (/^[\dA-F-]{36}\.\w+$/.test(item.name)) item.delete();
  } catch (error) {
    console.error(error);
  }
}

/** Where "Download my diary" waits while it is being shared. */
export const downloadFolder = "download";
export const clearDownload = () => clearCache(downloadFolder);

function clearCache(name: string) {
  try {
    const cache = new Directory(Paths.cache, name);
    if (cache.exists) cache.delete();
  } catch (error) {
    console.error(error);
  }
}

/**
 * Clears files left behind if the app was closed while a visit was being logged, except those of the
 * one draft that is kept.
 */
export function clearLeftoverPhotos() {
  try {
    const saved = new Set(
      db.getAllSync<{ file: string }>("SELECT file FROM photos").map(({ file }) => file),
    );
    if (folder().exists) {
      // What `list` is made of. With thousands of photos that takes seconds, because it makes a file
      // of each. So does `info`, which adds up their sizes.
      for (const { uri, isDirectory } of folder().listAsRecords()) {
        const name = decodeURIComponent(uri.slice(uri.lastIndexOf("/") + 1));
        if (!saved.has(name)) (isDirectory ? new Directory(uri) : new File(uri)).delete();
      }
    }
  } catch (error) {
    console.error(error);
  }
  clearOriginals();
  clearDownload();
  try {
    const kept = readDraft()?.visit.photos ?? [];
    if (!drafts().exists) return;
    for (const item of drafts().list()) if (!kept.includes(item.name)) item.delete();
  } catch (error) {
    console.error(error);
  }
}
