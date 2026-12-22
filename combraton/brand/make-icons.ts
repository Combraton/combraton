// oxlint-disable effecttsgo/node-builtin-import -- A plain script that reads and writes a few files.
// Makes every web icon from mark.svg. Run it after the mark or its colours change.
import * as NodeFSP from "node:fs/promises";
import * as NodeModule from "node:module";
import * as NodePath from "node:path";

import { encodePngIco } from "../../scripts/lib/icon-export.ts";

const TILE = "#1a0f07";
const ORANGE = "#eb9a62";

/** The part of the image library this script uses. */
type Rasterise = (svg: Buffer) => { png(): { toBuffer(): Promise<Buffer> } };

// The image library is installed for T3's own icon scripts; we borrow it, so its types are ours.
const sharp = NodeModule.createRequire(new URL("../../scripts/package.json", import.meta.url))(
  "sharp",
) as Rasterise;

// Where the web app serves its files from. They are written, not imported.
const target = NodePath.join(import.meta.dirname, "../../apps/web/public");
const mark = (await NodeFSP.readFile(new URL("mark.svg", import.meta.url), "utf8")).replace(
  "currentColor",
  ORANGE,
);

/** The app icon at `size` pixels: the mark on a rounded dark tile. */
function renderIcon(size: number): Promise<Buffer> {
  const drawing = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}"><rect width="24" height="24" rx="5.4" fill="${TILE}"/>${mark}</svg>`;
  return sharp(Buffer.from(drawing)).png().toBuffer();
}

const pngSizes = {
  "favicon-16x16.png": 16,
  "favicon-32x32.png": 32,
  "apple-touch-icon.png": 180,
  "icon-192x192.png": 192,
  "icon-512x512.png": 512,
};
for (const [name, size] of Object.entries(pngSizes)) {
  await NodeFSP.writeFile(NodePath.join(target, name), await renderIcon(size));
}
const favicon = await Promise.all(
  [16, 24, 32, 48, 64].map(async (size) => ({ size, contents: await renderIcon(size) })),
);
await NodeFSP.writeFile(NodePath.join(target, "favicon.ico"), encodePngIco(favicon));
