// Plays the rule by chance: a merge changes nothing in the person's folder that the list before it
// did not show. The seed is fixed, so a failure comes back.
// oxlint-disable effecttsgo/node-builtin-import -- the test looks at bytes, modes and links itself
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { RunFolders } from "@combraton/runner";
import { expect, it } from "@effect/vitest";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";

import { layerFolders, makeProject, makeRun, write } from "./folderTestkit.ts";

const players = 8;
const rounds = 30;
// A busy computer plays fewer rounds, but these always.
const leastRounds = 5;
const enough = 25_000;
const slow = { timeout: 120_000 };

/** Numbers that look like chance, but are the same for the same seed. */
const chance = (seed: number) => {
  let state = seed;
  return (below: number) => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
    return (state >>> 8) % below;
  };
};
type Chance = ReturnType<typeof chance>;

/** Every file with its bytes and whether it can be run, and every link with its target. */
const look = (folder: string) => {
  const files = new Map<string, string>();
  const walk = (below: string) => {
    for (const entry of NodeFS.readdirSync(NodePath.join(folder, below), { withFileTypes: true })) {
      const name = NodePath.posix.join(below, entry.name);
      const file = NodePath.join(folder, name);
      if (name === ".git") continue;
      if (entry.isDirectory()) walk(name);
      else if (entry.isSymbolicLink()) files.set(name, `link ${NodeFS.readlinkSync(file)}`);
      else {
        const kind = (NodeFS.statSync(file).mode & 0o100) === 0 ? "file" : "tool";
        files.set(name, `${kind} ${NodeFS.readFileSync(file, "latin1")}`);
      }
    }
  };
  walk("");
  return files;
};

const putBack = (folder: string, files: ReadonlyMap<string, string>) => {
  for (const name of NodeFS.readdirSync(folder)) {
    if (name !== ".git") NodeFS.rmSync(NodePath.join(folder, name), { recursive: true });
  }
  for (const [name, text] of files) {
    write(folder, name, Buffer.from(text.slice(5), "latin1"));
    if (text.startsWith("tool")) NodeFS.chmodSync(NodePath.join(folder, name), 0o755);
  }
  NodeFS.rmSync(NodePath.join(folder, ".git/info/exclude"), { force: true });
};

const newNames = ["new.txt", "src/new é.txt", "more/deep/new.txt"];

/** One small change, as an agent, a tool or a person makes it. */
const changeOne = (folder: string, next: Chance, line: string) => {
  const names = [...look(folder).keys()].filter((name) => name !== ".gitignore");
  const name = names[next(names.length)] ?? "kept.txt";
  const file = NodePath.join(folder, name);
  const other = newNames[next(newNames.length)] ?? "new.txt";
  const actions = [
    () => write(folder, other, `${line}\n`),
    () => write(folder, name, `${line}\r\nwith bytes \u0000\n`),
    () => NodeFS.appendFileSync(file, `${line}\n`),
    () => NodeFS.rmSync(file),
    () => {
      NodeFS.mkdirSync(NodePath.dirname(NodePath.join(folder, other)), { recursive: true });
      NodeFS.renameSync(file, NodePath.join(folder, other));
    },
    () => NodeFS.appendFileSync(NodePath.join(folder, ".gitignore"), `/${name}\n`),
    () => write(folder, ".git/info/exclude", `/${name}\n/${other}\n`),
    () => NodeFS.lstatSync(file).isFile() && NodeFS.chmodSync(file, 0o755),
    () => {
      NodeFS.rmSync(file);
      NodeFS.symlinkSync("somewhere", file);
    },
  ];
  const isLink = NodeFS.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink() === true;
  // Writing into a link that leads nowhere makes a file elsewhere, so a link is only taken away.
  actions[isLink ? 3 : next(actions.length)]?.();
};

/** What the person reads must be all of it: the patch makes the file of the start the merged one. */
const checkPatch = (
  patch: string,
  start: string | undefined,
  wanted: string | undefined,
  at: string,
) => {
  if (start?.startsWith("link") || wanted?.startsWith("link")) return;
  const lines = Buffer.from(patch)
    .toString("latin1")
    .split(/^@@ .*\n/m)
    .slice(1)
    .join("")
    .match(/.*\n/g);
  const textOf = (sign: string) =>
    (lines ?? [])
      .filter((line) => line.startsWith(" ") || line.startsWith(sign))
      .map((line) => line.slice(1))
      .join("");
  const [old, now] = [start?.slice(5) ?? "", wanted?.slice(5) ?? ""];
  expect(old.endsWith(textOf("-")), at).toBe(true);
  // The files are short, so there is one place with changes, and only lines above it are left out.
  expect(old.slice(0, old.length - textOf("-").length) + textOf("+"), at).toBe(now);
};

/** Plays one round and says how it ended. */
const play = Effect.fn("play")(function* (
  places: { readonly home: string; readonly folder: string },
  start: ReadonlyMap<string, string>,
  next: Chance,
  round: string,
) {
  const { home, folder } = places;
  const folders = yield* RunFolders;
  putBack(home, start);
  putBack(folder, start);
  for (let left = 1 + next(4); left > 0; left -= 1) changeOne(folder, next, `agent ${left}`);
  for (let left = next(4); left > 0; left -= 1) changeOne(home, next, `person ${left}`);
  const before = look(home);
  const seen = look(folder);
  const list = yield* folders.changes(folder);
  if (next(4) === 0) changeOne(folder, next, "too late");
  const merge = yield* folders.mergeInto({ folder, projectFolder: home, seen: list.state });
  const after = look(home);
  if (!merge.merged) {
    expect(after, round).toEqual(before);
    return merge.why;
  }
  const expected = new Map(before);
  for (const { path, how, patch } of list.files) {
    const wanted = seen.get(path);
    // A file is not removed only because git ignores it now.
    expect(wanted === undefined, `${round}, ${path}`).toBe(how === "removed");
    // Only the state at the start may be replaced, or one that is the wanted one already.
    expect([start.get(path), wanted], `${round}, ${path}`).toContain(before.get(path));
    if (patch !== null) checkPatch(patch, start.get(path), wanted, `${round}, ${path}`);
    if (wanted === undefined) expected.delete(path);
    else expected.set(path, wanted);
  }
  const sorted = (files: ReadonlyMap<string, string>) => Object.fromEntries([...files].toSorted());
  expect(sorted(after), round).toEqual(sorted(expected));
  expect(merge.files, round).toEqual(list.files.map(({ path }) => path));
  return "merged";
});

it.live(
  "does by chance what the list said, and nothing else",
  () =>
    Effect.gen(function* () {
      const playAll = Effect.fnUntraced(function* (player: number) {
        const { folder: home } = yield* makeProject();
        write(home, "notes.txt", "never committed\n");
        write(home, "data/deep.txt", "never committed\n");
        const { folder } = yield* makeRun(home, { runId: `run-${player}` });
        const start = look(home);
        const next = chance(player * 7919);
        const begin = yield* Clock.currentTimeMillis;
        const ends: string[] = [];
        for (let round = 0; round < rounds; round += 1) {
          const isLate = (yield* Clock.currentTimeMillis) - begin > enough;
          if (isLate && round >= leastRounds) break;
          const name = `player ${player}, round ${round}`;
          ends.push(yield* play({ home, folder }, start, next, name));
        }
        return ends;
      });
      const all = Array.from({ length: players }, (_, at) => playAll(at + 1));
      const ends = (yield* Effect.all(all, { concurrency: "unbounded" })).flat();
      for (const end of ["merged", "clash", "notSeen"]) {
        expect(ends.filter((one) => one === end).length, end).toBeGreaterThan(1);
      }
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);
