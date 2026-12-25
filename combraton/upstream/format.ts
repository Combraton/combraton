// oxlint-disable effecttsgo/node-builtin-import -- a plain script that runs the formatter on files it writes
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

const FORMATTER = NodePath.resolve(import.meta.dirname, "../../node_modules/vite-plus/bin/vp");
// The formatter's defaults are T3's style. This one setting is theirs, in the root `vite.config.ts`.
const SETTINGS = "export default { fmt: { sortPackageJson: {} } };\n";

/** A file before and after the rename. */
export interface RenamedText {
  readonly path: string;
  readonly before: string;
  readonly after: string;
}

// Each file gets a folder of its own, named by a number. A settings file among them could change
// how the others are formatted or run as code, so every name that is not needed is replaced.
function placeOf(path: string, index: number) {
  const name = NodePath.basename(path);
  const known = /^(?:package|tsconfig[\w.]*)\.json$/.test(name);
  return `${index}/${known ? name : `file${NodePath.extname(name)}`}`;
}

type Option = "--write" | "--list-different";

function runFormatter(folder: string, option: Option): string {
  const { error, status, stdout, stderr } = NodeChildProcess.spawnSync(
    // Windows cannot start the file itself.
    process.execPath,
    [FORMATTER, "fmt", option, "--no-error-on-unmatched-pattern", "."],
    { cwd: folder, encoding: "utf8", maxBuffer: 2 ** 28 },
  );
  if (error) {
    throw new Error("Cannot run the formatter. Run `pnpm install` first.", { cause: error });
  }
  // Listing ends with 1 when it lists something.
  if (status !== 0 && !(option === "--list-different" && stdout !== "")) {
    throw new Error(`The formatter failed: ${stderr || stdout}`);
  }
  return stdout;
}

/** Runs the formatter on `texts`, each in its place in a new folder, and passes on what `read` finds. */
function withFormatter<T>(
  texts: ReadonlyArray<readonly [place: string, text: string]>,
  option: Option,
  read: (folder: string, printed: string) => T,
): T {
  const folder = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "combraton-format-"));
  try {
    NodeFS.writeFileSync(NodePath.join(folder, "vite.config.mjs"), SETTINGS);
    // The formatter only runs in a folder that is a package.
    NodeFS.writeFileSync(NodePath.join(folder, "package.json"), '{ "private": true }\n');
    for (const [place, text] of texts) {
      NodeFS.mkdirSync(NodePath.join(folder, NodePath.dirname(place)));
      NodeFS.writeFileSync(NodePath.join(folder, place), text);
    }
    const printed = runFormatter(folder, option);
    // Its first pass can leave a line that its second pass breaks in another place.
    if (option === "--write") runFormatter(folder, option);
    return read(folder, printed);
  } finally {
    NodeFS.rmSync(folder, { recursive: true, force: true });
  }
}

/**
 * The renamed texts, with lines broken where T3's formatter breaks them for our longer name. A
 * file that was not formatted before the rename, such as a generated one, stays as it is.
 */
export function formatRenamed(files: ReadonlyArray<RenamedText>): string[] {
  const places = files.map(({ path }, index) => placeOf(path, index));
  const at = (index: number) => places[index] ?? "";
  const before = files.map((file, index) => [at(index), file.before] as const);
  const unformatted = withFormatter(before, "--list-different", (_, printed) => {
    const lines = printed.split("\n").map((line) => line.trim().replaceAll("\\", "/"));
    return new Set(lines);
  });
  const after = files
    .map((file, index) => [at(index), file.after] as const)
    .filter(([place]) => !unformatted.has(place));
  return withFormatter(after, "--write", (folder) =>
    files.map((file, index) =>
      unformatted.has(at(index))
        ? file.after
        : NodeFS.readFileSync(NodePath.join(folder, at(index)), "utf8"),
    ),
  );
}
