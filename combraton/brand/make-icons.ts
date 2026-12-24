// oxlint-disable effecttsgo/node-builtin-import -- A plain script that reads and writes a few files.
// Makes every icon from mark.svg. Run it after the mark or its colours change.
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import sharp from "sharp";

import { encodePngIco, WINDOWS_ICON_SIZES } from "../../scripts/lib/icon-export.ts";

const TILE = "#1a0f07";
const ORANGE = "#eb9a62";

// With a size of its own, so that it stays on the tile when there is a margin.
const mark = (await NodeFSP.readFile(new URL("mark.svg", import.meta.url), "utf8"))
  .replace("<svg ", '<svg width="24" height="24" ')
  .replace("currentColor", ORANGE);

/** The app icon at `size` pixels: the mark on a rounded dark tile, with `margin` empty units around. */
function renderIcon(size: number, margin = 0): Promise<Buffer> {
  const box = 24 + 2 * margin;
  const drawing = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-margin} ${-margin} ${box} ${box}" width="${size}" height="${size}"><rect width="24" height="24" rx="5.4" fill="${TILE}"/>${mark}</svg>`;
  return sharp(Buffer.from(drawing)).png().toBuffer();
}

const renderIco = async (sizes: ReadonlyArray<number>) =>
  encodePngIco(
    await Promise.all(sizes.map(async (size) => ({ size, contents: await renderIcon(size) }))),
  );

// The files are written, not imported, so these paths are no imports of T3's code.
const web = NodePath.join(import.meta.dirname, "../../apps/web/public");
const docs = NodePath.join(import.meta.dirname, "../../apps/docs/public");
const desktop = NodePath.join(import.meta.dirname, "icons");
// macOS wants an icon of 824 pixels in a picture of 1024.
const macMargin = (24 * 100) / 824;
const favicon = await renderIco([16, 24, 32, 48, 64]);

const icons = {
  [`${web}/favicon-16x16.png`]: await renderIcon(16),
  [`${web}/favicon-32x32.png`]: await renderIcon(32),
  [`${web}/apple-touch-icon.png`]: await renderIcon(180),
  [`${web}/icon-192x192.png`]: await renderIcon(192),
  [`${web}/icon-512x512.png`]: await renderIcon(512),
  [`${web}/favicon.ico`]: favicon,
  [`${docs}/apple-touch-icon.png`]: await renderIcon(180),
  [`${docs}/favicon.ico`]: favicon,
  [`${docs}/logo.svg`]: await NodeFSP.readFile(new URL("mark.svg", import.meta.url)),
  [`${desktop}/macos.png`]: await renderIcon(1024, macMargin),
  [`${desktop}/linux.png`]: await renderIcon(1024),
  [`${desktop}/windows.ico`]: await renderIco(WINDOWS_ICON_SIZES),
};
await NodeFSP.mkdir(desktop, { recursive: true });
for (const [path, icon] of Object.entries(icons)) await NodeFSP.writeFile(path, icon);
