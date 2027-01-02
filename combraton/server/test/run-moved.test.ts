// A file that got another name on its way still belongs to every step that changed it.
import type { RunFiles } from "@combraton/drawing/views";
import { expect } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { test } from "./old-folders.ts";
import { runAtWork } from "./run-at-work.ts";

const byWhom = ({ files }: RunFiles) => files.map(({ path, how, steps }) => [path, how, steps]);

test(
  "a file that one step made and the next one moved belongs to both, each with its own lines",
  Effect.fnUntraced(function* (place, server) {
    const run = yield* runAtWork(place, server);
    yield* run.begin("build");
    yield* run.write("a.ts", "all of it by build\n");
    yield* run.end("build", { changedFiles: ["a.ts"] });
    yield* run.begin("tests");
    yield* run.remove("a.ts");
    yield* run.write("b.ts", "all of it by build\n");
    expect(byWhom(yield* run.files())).toEqual([["b.ts", "added", ["build", "tests"]]]);
    const build = yield* run.lines("b.ts", "build");
    expect(build).toMatchObject({ path: "a.ts", how: "added", noLines: null, rounds: [1] });
    expect(build.patch).toContain("+all of it by build\n");
    expect(yield* run.lines("b.ts", "tests")).toMatchObject({
      path: "b.ts",
      movedFrom: "a.ts",
      how: "renamed",
      noLines: "sameText",
      rounds: [1],
    });
  }),
);

test(
  "a file that was moved twice is followed back through both names",
  Effect.fnUntraced(function* (place, server) {
    const run = yield* runAtWork(place, server);
    yield* run.begin("build");
    yield* run.remove("login.ts");
    yield* run.write("one.ts", "old");
    // An agent can name only the new one of the two.
    yield* run.end("build", { changedFiles: ["one.ts"] });
    yield* run.begin("tests");
    yield* run.remove("one.ts");
    yield* run.write("two.ts", "old");
    const now = yield* run.files();
    expect(byWhom(now)).toEqual([["two.ts", "renamed", ["build", "tests"]]]);
    expect(now.files[0]?.movedFrom).toBe("login.ts");
    const first = { path: "one.ts", movedFrom: "login.ts", noLines: "sameText", rounds: [1] };
    expect(yield* run.lines("two.ts", "build")).toMatchObject(first);
    const second = { path: "two.ts", movedFrom: "one.ts", noLines: "sameText", rounds: [1] };
    expect(yield* run.lines("two.ts", "tests")).toMatchObject(second);
  }),
);

test(
  "a file that was moved and then removed belongs to the step that removed it too",
  Effect.fnUntraced(function* (place, server) {
    const run = yield* runAtWork(place, server);
    yield* run.begin("build");
    yield* run.remove("login.ts");
    yield* run.write("src/login.ts", "old");
    yield* run.end("build", { changedFiles: ["login.ts", "src/login.ts"] });
    yield* run.begin("tests");
    yield* run.remove("src/login.ts");
    expect(byWhom(yield* run.files())).toEqual([["login.ts", "removed", ["build", "tests"]]]);
    const moved = { path: "src/login.ts", movedFrom: "login.ts", noLines: "sameText" };
    expect(yield* run.lines("login.ts", "build")).toMatchObject(moved);
    const removed = yield* run.lines("login.ts", "tests");
    expect(removed).toMatchObject({ path: "src/login.ts", how: "removed", noLines: null });
  }),
);

test(
  "a step that left a file as it was has no round of it, whatever it told",
  Effect.fnUntraced(function* (place, server) {
    const run = yield* runAtWork(place, server);
    yield* run.begin("build");
    yield* run.end("build", { changedFiles: ["login.ts"] });
    yield* run.begin("tests");
    yield* run.write("login.ts", "by tests\n");
    expect(byWhom(yield* run.files())).toEqual([["login.ts", "changed", ["tests"]]]);
    const none = { noLines: "notChanged", rounds: [], round: null };
    expect(yield* run.lines("login.ts", "build")).toMatchObject(none);
  }),
);
