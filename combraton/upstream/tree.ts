// oxlint-disable effecttsgo/node-builtin-import -- a plain script that talks to git
import * as NodeBuffer from "node:buffer";
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

/** A file as git stores it. `text` is missing for pictures and other files that are not text. */
export interface TreeFile {
  readonly mode: string;
  readonly id: string;
  readonly path: string;
  readonly text?: string;
}

function git(root: string, args: ReadonlyArray<string>, input: string | Buffer = "", index = "") {
  const env = index ? { ...process.env, GIT_INDEX_FILE: index } : process.env;
  return NodeChildProcess.execFileSync("git", args, { cwd: root, input, env, maxBuffer: 2 ** 31 });
}

/** The text of a file, or nothing for a picture and other files that are not text. */
export function textOf(body: Buffer): { text?: string } {
  return body.includes(0) || !NodeBuffer.isUtf8(body) ? {} : { text: body.toString("utf8") };
}

/** Every file of `commit`. It reads git's store, not the folder, so nothing is checked out or run. */
export function readTree(root: string, commit: string): TreeFile[] {
  const files = git(root, ["ls-tree", "-r", "-z", "--full-tree", commit])
    .toString("utf8")
    .split("\0")
    .filter(Boolean)
    .map((line) => {
      const [about = "", path = ""] = line.split("\t");
      const [mode = "", , id = ""] = about.split(" ");
      return { mode, id, path };
    });
  const bodies = git(root, ["cat-file", "--batch"], files.map(({ id }) => `${id}\n`).join(""));
  let at = 0;
  return files.map((file) => {
    // Each answer is `<id> <type> <size>`, a line break, the content and a line break.
    const start = bodies.indexOf("\n", at) + 1;
    const size = Number(bodies.toString("utf8", at, start).trim().split(" ")[2]);
    at = start + size + 1;
    return { ...file, ...textOf(bodies.subarray(start, start + size)) };
  });
}

/** Stores `texts` in git and returns their ids in the same order. */
function storeTexts(root: string, folder: string, texts: ReadonlyArray<string>): string[] {
  const names = texts.map((text, index) => {
    const name = NodePath.join(folder, String(index));
    NodeFS.writeFileSync(name, text);
    return name;
  });
  const ids = git(root, ["hash-object", "-w", "--no-filters", "--stdin-paths"], names.join("\n"));
  return ids.toString("utf8").split("\n").filter(Boolean);
}

/** Stores the files as a tree of git and returns its id. No branch and no folder changes. */
export function writeTree(root: string, files: ReadonlyArray<TreeFile & { changed: boolean }>) {
  const folder = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "combraton-tree-"));
  try {
    const changed = files.filter((file) => file.changed);
    const ids = storeTexts(
      root,
      folder,
      changed.map(({ text = "" }) => text),
    );
    const idOf = new Map(changed.map((file, index) => [file.path, ids[index]]));
    const lines = files.map(
      (file) => `${file.mode} ${idOf.get(file.path) ?? file.id}\t${file.path}\0`,
    );
    const index = NodePath.join(folder, "index");
    git(root, ["update-index", "-z", "--index-info"], lines.join(""), index);
    return git(root, ["write-tree"], "", index).toString("utf8").trim();
  } finally {
    NodeFS.rmSync(folder, { recursive: true, force: true });
  }
}
