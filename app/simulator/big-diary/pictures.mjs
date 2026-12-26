import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** As large as the app saves them: 1,600 pixels wide and a few hundred kilobytes. */
export function makePictures() {
  const folder = mkdtempSync(join(tmpdir(), "big-diary-"));
  const [width, height] = [1600, 1200];
  const files = [0, 1, 2, 3].map((which) => {
    const picture = Buffer.alloc(54 + width * height * 3);
    picture.write("BM");
    picture.writeUInt32LE(picture.length, 2);
    picture.writeUInt32LE(54, 10);
    picture.writeUInt32LE(40, 14);
    picture.writeInt32LE(width, 18);
    picture.writeInt32LE(height, 22);
    picture.writeUInt16LE(1, 26);
    picture.writeUInt16LE(24, 28);
    for (let y = 0, at = 54; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const wave = 90 + 70 * Math.sin(x / (40 + 9 * which)) * Math.cos(y / (33 + 7 * which));
        // A little grain, or it would pack much smaller than a photo.
        const grain = ((x * 7919 + y * 104729) % 11) - 5;
        picture[at++] = 30 + wave + grain;
        picture[at++] = 50 + wave + grain;
        picture[at++] = 80 + wave + grain;
      }
    }
    const [from, to] = [join(folder, `${which}.bmp`), join(folder, `${which}.jpg`)];
    writeFileSync(from, picture);
    execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "80", from, "--out", to], {
      stdio: "ignore",
    });
    return to;
  });
  return { folder, files };
}
