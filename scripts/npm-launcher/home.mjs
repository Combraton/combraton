// Where our data is.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function dataFolder() {
  const raw = (process.env.COMBRATON_HOME || "").trim();
  if (raw === "") return path.join(os.homedir(), ".combraton");
  if (raw === "~") return os.homedir();
  if (raw.startsWith("~/") || raw.startsWith("~\\")) return path.join(os.homedir(), raw.slice(2));
  return path.resolve(raw);
}

/** Where `file` really leads, one part at a time, also by links that point at nothing yet. */
function followLinks(file) {
  let current = path.parse(file).root;
  const parts = file.slice(current.length).split(/[/\\]/).reverse();
  let followed = 0;
  for (let part = parts.pop(); part !== undefined; part = parts.pop()) {
    if (part === "..") current = path.dirname(current);
    if (part === "" || part === "." || part === "..") continue;
    const next = path.join(current, part);
    let target;
    try {
      target = followed < 40 ? fs.readlinkSync(next) : undefined;
    } catch {
      target = undefined;
    }
    if (target === undefined) {
      current = next;
      continue;
    }
    followed += 1;
    const root = path.isAbsolute(target) ? path.parse(target).root : "";
    if (root !== "") current = root;
    parts.push(...target.slice(root.length).split(/[/\\]/).reverse());
  }
  return current;
}

/** Upstream's own folder is never ours to write to. */
export function combratonHome() {
  const folder = dataFolder();
  const written = (process.env.COMBRATON_HOME || "").trim();
  // As `path.resolve` reads it, and as the system does, which follows a link before `..`.
  const places = [folder, followLinks(folder)];
  if (path.isAbsolute(written)) places.push(followLinks(written));
  const theirs = path.join(os.homedir(), ".t3");
  const forbidden = [theirs, followLinks(theirs)].map((t) => `${t}${path.sep}`.toLowerCase());
  const inside = (place) =>
    forbidden.some((t) => `${place}${path.sep}`.toLowerCase().startsWith(t));
  if (places.some(inside)) {
    throw new Error(
      `${folder} is inside the .t3 folder of another app. Choose another data folder.`,
    );
  }
  return folder;
}
