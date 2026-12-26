import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";
import * as TestClock from "effect/testing/TestClock";

import { idOf, ProjectMemory } from "../src/index.ts";
import { killed, layerMemory, link, makeFolder, note, put, remove, runWriter } from "./support.ts";

const inMemory = Effect.provide(layerMemory(":memory:"));
const everyLine = Effect.flatMap(
  SqlClient.SqlClient,
  (sql) => sql`SELECT memory_id FROM memories UNION ALL
    SELECT memory_id FROM memory_files UNION ALL SELECT memory_id FROM memory_words`,
);
const makeProject = (id = "project-1") => Effect.map(makeFolder, (folder) => ({ id, folder }));

it.live("keeps a note with its source and the fingerprint of each file as it is now", () =>
  Effect.gen(function* () {
    const project = yield* makeProject();
    put(project, "src/tax.ts", "abc");
    const memory = yield* ProjectMemory;
    const source = { workId: "work", runId: "run", stepId: "step", chatId: null };
    const [saved] = yield* memory.save({
      project,
      notes: [note(" Round down ", { by: "claude", files: ["./src/tax.ts", "gone.ts"], source })],
    });
    expect(saved).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{16}$/),
      kind: "decision",
      text: "Round down",
      by: "claude",
      confirmed: false,
      source,
      files: [
        { path: "gone.ts", hash: "" },
        // The SHA-256 of "abc".
        {
          path: "src/tax.ts",
          hash: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
        },
      ],
      savedAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/),
    });
    expect(idOf(project.id, { kind: "decision", text: " round  DOWN" })).toBe(saved?.id);
    expect((yield* memory.list({ project })).map((entry) => entry.memory)).toEqual([saved]);
  }).pipe(Effect.scoped, inMemory),
);

it.live("never keeps a path that leads out of the project", () =>
  Effect.gen(function* () {
    const project = yield* makeProject();
    const other = yield* makeProject();
    put(other, "secret.txt", "secret");
    put(project, "src/a.ts", "a");
    link(project, "way-out", other.folder);
    link(project, "way-in", `${project.folder}/src`);
    const memory = yield* ProjectMemory;
    const files = [
      "../secret.txt",
      "src/../../x",
      "/etc/hosts",
      "",
      ".",
      "way-out/secret.txt",
      "way-out/new.txt",
      "way-in/a.ts",
      `${project.folder}/src/a.ts`,
      "..notes",
    ];
    const [saved] = yield* memory.save({ project, notes: [note("One", { files })] });
    expect(saved?.files.map((file) => file.path)).toEqual(["..notes", "src/a.ts", "way-in/a.ts"]);
  }).pipe(Effect.scoped, inMemory),
);

it.live("keeps the same note once, whatever its spaces and capitals", () =>
  Effect.gen(function* () {
    const project = yield* makeProject();
    const other = yield* makeProject("project-2");
    const memory = yield* ProjectMemory;
    const save = (text: string, part?: Parameters<typeof note>[1]) =>
      memory.save({ project, notes: [note(text, part)] });
    const [first] = yield* save("Round  DOWN", { by: "codex" });
    const [again] = yield* save(" round\ndown ", { by: "claude" });
    expect(again).toEqual(first);
    yield* save("Round down", { kind: "finding" });
    yield* memory.save({ project: other, notes: [note("Round down")] });
    expect(yield* memory.list({ project })).toHaveLength(2);

    const both = yield* memory.save({ project, notes: [note("Two"), note("two"), note("  ")] });
    expect(both.map((saved) => saved.text)).toEqual(["two"]);
  }).pipe(Effect.scoped, inMemory),
);

it.live(
  "a note that an agent saves again keeps its fingerprints, only the person renews them",
  () =>
    Effect.gen(function* () {
      const project = yield* makeProject();
      const memory = yield* ProjectMemory;
      const outdatedAfter = (by: "person" | "claude", content: string, files = ["a.ts"]) =>
        Effect.gen(function* () {
          put(project, "a.ts", content);
          yield* memory.save({ project, notes: [note("Rule", { by, files })] });
          return (yield* memory.list({ project })).map((entry) => entry.maybeOutdated);
        });
      expect(yield* outdatedAfter("claude", "1", ["a.ts", "later.ts"])).toEqual([false]);
      put(project, "later.ts", "it is there now");
      expect(yield* outdatedAfter("claude", "22", ["a.ts", "later.ts", "b.ts"])).toEqual([true]);
      const [entry] = yield* memory.list({ project });
      expect(entry?.changedFiles).toEqual(["a.ts"]);
      expect(entry?.memory.files.map(({ path }) => path)).toEqual(["a.ts", "b.ts", "later.ts"]);
      expect(entry?.memory.files[2]?.hash).toBe("");
      expect(yield* outdatedAfter("person", "333")).toEqual([false]);
      expect(yield* outdatedAfter("claude", "4444")).toEqual([true]);
      expect(yield* outdatedAfter("person", "55555")).toEqual([false]);
    }).pipe(Effect.scoped, inMemory),
);

it.live("a save by the person takes the files as they are now, also when one is gone", () =>
  Effect.gen(function* () {
    const project = yield* makeProject();
    const memory = yield* ProjectMemory;
    const filesAfter = (...files: readonly string[]) =>
      Effect.gen(function* () {
        yield* memory.save({ project, notes: [note("Rule", { files })] });
        const [entry] = yield* memory.list({ project });
        return [entry?.memory.files.map(({ path }) => path), entry?.maybeOutdated];
      });
    put(project, "a.ts", "a");
    expect(yield* filesAfter("a.ts")).toEqual([["a.ts"], false]);
    remove(project, "a.ts");
    put(project, "b.ts", "a");
    expect(yield* memory.list({ project })).toMatchObject([{ changedFiles: ["a.ts"] }]);
    expect(yield* filesAfter("a.ts")).toEqual([["a.ts"], false]);
    expect(yield* filesAfter("b.ts")).toEqual([["b.ts"], false]);
    expect(yield* filesAfter()).toEqual([[], false]);
  }).pipe(Effect.scoped, inMemory),
);

it.live("only the person brings a dropped note back, with the new spelling", () =>
  Effect.gen(function* () {
    const project = yield* makeProject();
    const memory = yield* ProjectMemory;
    const source = { runId: "run" };
    const byAgent = note("use redis", { by: "claude", files: ["a.ts"], source });
    const [saved] = yield* memory.save({ project, notes: [byAgent] });
    const ids = [saved?.id ?? ""];
    yield* memory.drop({ ids });
    yield* memory.drop({ ids });
    expect(yield* memory.save({ project, notes: [byAgent] })).toEqual([]);
    expect(yield* memory.list({ project })).toEqual([]);

    const back = yield* memory.save({ project, notes: [note("Use  Redis")] });
    const own = { source: note("").source, savedAt: expect.any(String) };
    const now = {
      id: ids[0],
      text: "Use  Redis",
      by: "person",
      confirmed: true,
      files: [],
      ...own,
    };
    expect(back).toEqual([{ ...saved, ...now }]);
    expect((yield* memory.list({ project })).map((entry) => entry.memory)).toEqual(back);
  }).pipe(Effect.scoped, inMemory),
);

it.live("a note that the person only confirms by saving it again stays by its author", () =>
  Effect.gen(function* () {
    const project = yield* makeProject();
    const memory = yield* ProjectMemory;
    yield* memory.save({ project, notes: [note("The build is slow", { by: "codex" })] });
    const [same] = yield* memory.save({ project, notes: [note("The build is slow")] });
    expect(same).toMatchObject({ by: "codex", confirmed: true });
    const [spelled] = yield* memory.save({ project, notes: [note("The Build is slow")] });
    expect(spelled).toMatchObject({ id: same?.id, text: "The Build is slow", by: "person" });
  }).pipe(Effect.scoped, inMemory),
);

it.live("a dropped note that the person confirms after all is back, still by its author", () =>
  Effect.gen(function* () {
    const project = yield* makeProject();
    const memory = yield* ProjectMemory;
    const byAgent = note("The build is slow", { by: "codex", files: ["a.ts"] });
    const [saved] = yield* memory.save({ project, notes: [byAgent] });
    const ids = [saved?.id ?? ""];
    yield* memory.drop({ ids });
    yield* memory.confirm({ ids });
    const kept = (yield* memory.list({ project })).map((entry) => entry.memory);
    expect(kept).toEqual([{ ...saved, confirmed: true }]);
  }).pipe(Effect.scoped, inMemory),
);

it.live("confirms and drops all of the ids or none", () =>
  Effect.gen(function* () {
    const project = yield* makeProject();
    const memory = yield* ProjectMemory;
    const [saved] = yield* memory.save({ project, notes: [note("One", { by: "codex" })] });
    const id = saved?.id ?? "";
    for (const call of [memory.confirm, memory.drop]) {
      expect(yield* Effect.flip(call({ ids: [id, "unknown"] }))).toMatchObject({
        reason: "notFound",
      });
    }
    expect(yield* memory.list({ project })).toMatchObject([{ memory: { confirmed: false } }]);
    yield* memory.confirm({ ids: [id] });
    yield* memory.confirm({ ids: [] });
    expect(yield* memory.list({ project })).toMatchObject([{ memory: { confirmed: true } }]);
  }).pipe(Effect.scoped, inMemory),
);

it.live("a fault between two writes leaves nothing half saved", () =>
  Effect.gen(function* () {
    const project = yield* makeProject();
    const memory = yield* ProjectMemory;
    const sql = yield* SqlClient.SqlClient;
    yield* sql`CREATE TRIGGER fault BEFORE INSERT ON memory_files WHEN NEW.path = 'b.ts'
      BEGIN SELECT RAISE(ABORT, 'the disk is full'); END`;
    const notes = [note("One", { files: ["a.ts"] }), note("Two", { files: ["b.ts"] })];
    expect(yield* Effect.flip(memory.save({ project, notes }))).toMatchObject({
      reason: "failed",
      message: "The notes could not be saved.",
    });
    expect(yield* everyLine).toEqual([]);
  }).pipe(Effect.scoped, inMemory),
);

it.live("a crash between two writes leaves nothing half saved", () =>
  Effect.gen(function* () {
    const project = yield* makeProject();
    const database = `${yield* makeFolder}/memory.sqlite`;
    expect(yield* runWriter(database, project.folder, "crash")).toBe(killed);
    yield* Effect.gen(function* () {
      expect(yield* everyLine).toEqual([]);
      const memory = yield* ProjectMemory;
      expect(yield* memory.save({ project, notes: [note("One")] })).toHaveLength(1);
    }).pipe(Effect.provide(layerMemory(database)));
  }).pipe(Effect.scoped),
);

it.live("two processes that write at once lose nothing and keep the same note once", () =>
  Effect.gen(function* () {
    const project = yield* makeProject();
    const database = `${yield* makeFolder}/memory.sqlite`;
    yield* Effect.gen(function* () {
      const writers = ["one", "two"].map((name) => runWriter(database, project.folder, name));
      expect(yield* Effect.all(writers, { concurrency: 2 })).toEqual([0, 0]);
      const listed = yield* (yield* ProjectMemory).list({ project });
      // 100 of their own from each, and 100 that both wrote.
      expect(listed).toHaveLength(300);
    }).pipe(Effect.provide(layerMemory(database)));
  }).pipe(Effect.scoped),
);

it.effect("a note that is still true keeps the day it was written", () =>
  Effect.gen(function* () {
    const project = yield* makeProject();
    const memory = yield* ProjectMemory;
    const save = (text: string, by: "person" | "codex" = "person") =>
      Effect.map(memory.save({ project, notes: [note(text, { by })] }), ([saved]) => saved);
    const written = yield* save("Round down", "codex");
    yield* TestClock.adjust("1 day");
    expect((yield* save("Round down"))?.savedAt).toBe(written?.savedAt);
    const spelled = yield* save("Round Down");
    expect(spelled?.savedAt).not.toBe(written?.savedAt);
    yield* memory.drop({ ids: [written?.id ?? ""] });
    yield* TestClock.adjust("1 day");
    expect((yield* save("Round Down"))?.savedAt).not.toBe(spelled?.savedAt);
  }).pipe(Effect.scoped, inMemory),
);

it.live("keeps a note of an agent that it does not know, and names nobody for it", () =>
  Effect.gen(function* () {
    const project = yield* makeProject();
    const memory = yield* ProjectMemory;
    yield* memory.save({ project, notes: [note("Round down", { by: "unknown" })] });
    const { items, others } = yield* memory.ask({ project, goal: "", files: [], givenTo: null });
    expect(items[0]?.memory.by).toBe("unknown");
    expect(others).toContain('Decision by another agent, not confirmed: "Round down"');
  }).pipe(Effect.scoped, inMemory),
);
