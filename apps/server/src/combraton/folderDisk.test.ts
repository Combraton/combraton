// What the disk of Windows refuses for a moment.
// oxlint-disable effecttsgo/node-builtin-import -- the test holds a real file open
import * as NodeFS from "node:fs";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { onWindows } from "@combraton/runner/testing";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { hasCode, writeWhole } from "./folderDisk.ts";
import { instead, removeAtEnd } from "./folderTestkit.ts";

// Opens a file on Windows so that nobody else can use it. Node has no name for it (`UV_FS_O_EXLOCK`).
const forItselfAlone = 0x10000000;

// Mac and Linux rename a file that another program has open.
it.live.skipIf(!onWindows)("writes over a file as soon as another program lets go of it", () =>
  Effect.gen(function* () {
    const made = NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "held "));
    const folder = yield* Effect.promise(() => made);
    yield* removeAtEnd(folder);
    const file = NodePath.join(folder, "a.txt");
    yield* Effect.promise(() => NodeFSP.writeFile(file, "old"));
    const flags = NodeFS.constants.O_RDONLY | forItselfAlone;
    const held = yield* Effect.promise(() => NodeFSP.open(file, flags));
    const refused: unknown[] = [];
    yield* instead("rename", (real) => async (from, to) => {
      try {
        await real(from, to);
      } catch (error) {
        refused.push(error);
        if (refused.length === 3) await held.close();
        throw error;
      }
    });
    yield* Effect.promise(() => writeWhole(file, "new"));
    expect(refused.map((error) => hasCode(error, "EPERM", "EACCES", "EBUSY"))).toEqual([
      true,
      true,
      true,
    ]);
    expect(yield* Effect.promise(() => NodeFSP.readFile(file, "utf8"))).toBe("new");
  }).pipe(Effect.scoped),
);
