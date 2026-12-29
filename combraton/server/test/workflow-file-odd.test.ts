// Odd things in the copy that the agent in the chat about a workflow reads: names that nobody can open,
// a copy without its time, and a file that becomes another one in the middle of a read.
import * as NodeServices from "@effect/platform-node/NodeServices";
import { onWindows } from "@combraton/runner/testing";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import type * as Path from "effect/Path";
import type * as Scope from "effect/Scope";

import { partOf } from "../src/others-words.ts";
import { copiedText } from "../src/workflow-file.ts";
import { key } from "./talk-about-work.ts";

const copied = { from: "2026-12-30T10:00:00.000Z", until: "2026-12-30T10:00:01.000Z" };

/** How long an answer is on its way to the agent. */
const bytesOf = (text: string) => new TextEncoder().encode(JSON.stringify(text)).length;

/** A copy with one file, as it is saved with its chat. */
const makeCopy = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const place = yield* fs.makeTempDirectoryScoped({ prefix: "a copy é " });
  const folder = `${place}/copy`;
  yield* fs.makeDirectory(folder);
  yield* fs.writeFileString(`${folder}/login.ts`, "old");
  return { fs, place, folder, chat: { chatId: "workflow-chat:1", folder, copied } };
});

const live = <A, E>(test: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path | Scope.Scope>) =>
  test.pipe(Effect.scoped, Effect.provide(NodeServices.layer));

describe("the list of a folder", () => {
  it.live("keeps all other names when one cannot be looked at", () =>
    live(
      Effect.gen(function* () {
        const { fs, folder, chat } = yield* makeCopy;
        // On Linux a name can be no text at all. It is listed so, and nothing is found by it.
        const odd = "gr\ufffd\ufffde.txt";
        const { text } = yield* copiedText(chat).pipe(
          Effect.provideService(FileSystem.FileSystem, {
            ...fs,
            readDirectory: (at) => Effect.map(fs.readDirectory(at), (names) => [...names, odd]),
          }),
        );
        expect(yield* fs.exists(`${folder}/${odd}`)).toBe(false);
        expect(text).toBe(`  "gr\ufffd\ufffde.txt" (cannot be looked at)\n  "login.ts"`);
      }),
    ),
  );

  it.live.skipIf(onWindows)("marks a name that is shown in another way than it is", () =>
    live(
      Effect.gen(function* () {
        const { fs, folder, chat } = yield* makeCopy;
        for (const name of ["a\nb.ts", `${key}.txt`, 'a "b" ü.ts']) {
          yield* fs.writeFileString(`${folder}/${name}`, "");
        }
        yield* fs.makeDirectory(`${folder}/c\nd`);
        yield* fs.symlink(`${folder}/login.ts`, `${folder}/e\nf`);
        const lines = (yield* copiedText(chat)).text.split("\n");
        expect(lines).toContain('  "a?b.ts" (its name cannot be written here)');
        expect(lines).toContain('  "c?d/" (its name cannot be written here)');
        expect(lines).toContain('  "e?f" (a link, its name cannot be written here)');
        const hidden = lines.filter((line) => line.includes("[hidden]"));
        expect(hidden).toEqual([expect.stringContaining(" (its name cannot be written here)")]);
        // One that only needs a \ in its quotes can be written, and it opens.
        expect(lines).toContain(String.raw`  "a \"b\" ü.ts"`);
        expect((yield* copiedText(chat, 'a "b" ü.ts')).text).toBe("It is empty.");
        const refused = yield* Effect.flip(copiedText(chat, "a?b.ts"));
        expect(refused.nextAction).toContain("no name opens it: tell the person so");
      }),
    ),
  );
});

describe("a copy", () => {
  it.live("whose time nobody saved is not read, also when its files are there", () =>
    live(
      Effect.gen(function* () {
        const { fs, folder } = yield* makeCopy;
        const chat = { chatId: "workflow-chat:1", folder };
        for (const name of [undefined, "login.ts"]) {
          const { message } = yield* Effect.flip(copiedText(chat, name));
          expect(message).toBe("Your copy of the project is not there now.");
        }
        expect(yield* fs.exists(`${folder}/login.ts`)).toBe(true);
      }),
    ),
  );

  it.live("gives nothing from outside when a file becomes a link after the first look", () =>
    live(
      Effect.gen(function* () {
        const { fs, place, folder, chat } = yield* makeCopy;
        yield* fs.writeFileString(`${place}/outside.txt`, "Nobody may read this");
        const file = `${folder}/login.ts`;
        // The list of the folder is the last thing of the first look.
        const swap = fs.remove(file).pipe(Effect.andThen(fs.symlink(`${place}/outside.txt`, file)));
        const read = copiedText(chat, "login.ts").pipe(
          Effect.provideService(FileSystem.FileSystem, {
            ...fs,
            readDirectory: (at) => Effect.tap(fs.readDirectory(at), () => swap),
          }),
        );
        const { message } = yield* Effect.flip(read);
        expect(message).toBe("There is no such file or folder in your copy of the project.");
        expect(yield* fs.readFileString(file)).toBe("Nobody may read this");
      }),
    ),
  );
});

it.live("every part says which file it is, and stays short enough with the longest name", () =>
  live(
    Effect.gen(function* () {
      const { fs, folder, chat } = yield* makeCopy;
      const deep = Array.from({ length: 3 }, () => "मेज़".repeat(15)).join("/");
      yield* fs.makeDirectory(`${folder}/${deep}`, { recursive: true });
      const name = `${deep}/a.txt`;
      yield* fs.writeFileString(`${folder}/${name}`, "चाबी मेज़ पर है\n".repeat(2000));
      const { head, text } = yield* copiedText(chat, name);
      expect(head).toContain('\n\nThe file "मेज़');
      const count = Number(/part 1 of (\d+)/.exec(yield* partOf(text, { head }))?.[1]);
      expect(count).toBeGreaterThan(2);
      // Also with more in front than any disk allows: what stands there counts.
      expect(bytesOf(yield* partOf(text, { head: "x".repeat(2000) }))).toBeLessThan(9500);
      for (let part = 1; part <= count; part++) {
        const answer = yield* partOf(text, { part, head });
        expect(answer.startsWith(`${head}\n\nThis is part ${part} of ${count}.`)).toBe(true);
        expect(bytesOf(answer)).toBeLessThan(9500);
      }
    }),
  ),
);
