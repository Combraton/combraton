import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { ProjectMemory } from "../src/index.ts";
import { layerMemory, link, makeFolder, note, put, remove, runWriter } from "./support.ts";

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

    const [byPerson] = yield* save("Round down");
    expect(byPerson).toMatchObject({ id: first?.id, by: "codex", confirmed: true });
    const both = yield* memory.save({ project, notes: [note("Two"), note("two"), note("  ")] });
    expect(both.map((saved) => saved.text)).toEqual(["Two"]);
  }).pipe(Effect.scoped, inMemory),
);

it.live("lets no agent refresh what the person confirmed", () =>
  Effect.gen(function* () {
    const project = yield* makeProject();
    const memory = yield* ProjectMemory;
    const outdatedAfter = (by: "person" | "claude", content: string) =>
      Effect.gen(function* () {
        put(project, "a.ts", content);
        yield* memory.save({ project, notes: [note("Rule", { by, files: ["a.ts"] })] });
        return (yield* memory.list({ project })).map((entry) => entry.maybeOutdated);
      });
    expect(yield* outdatedAfter("claude", "1")).toEqual([false]);
    expect(yield* outdatedAfter("claude", "22")).toEqual([false]);
    expect(yield* outdatedAfter("person", "333")).toEqual([false]);
    expect(yield* outdatedAfter("claude", "4444")).toEqual([true]);
    expect(yield* outdatedAfter("person", "55555")).toEqual([false]);
  }).pipe(Effect.scoped, inMemory),
);

it.live("keeps the fingerprint of a file that is gone when the note is saved again", () =>
  Effect.gen(function* () {
    const project = yield* makeProject();
    const memory = yield* ProjectMemory;
    const save = memory.save({ project, notes: [note("Rule", { files: ["a.ts"] })] });
    put(project, "a.ts", "a");
    const [first] = yield* save;
    remove(project, "a.ts");
    expect(yield* save).toEqual([first]);
    expect(yield* memory.list({ project })).toMatchObject([{ changedFiles: ["a.ts"] }]);
  }).pipe(Effect.scoped, inMemory),
);

it.live("a dropped note stays dropped, also when it is saved again", () =>
  Effect.gen(function* () {
    const project = yield* makeProject();
    const memory = yield* ProjectMemory;
    const [saved] = yield* memory.save({ project, notes: [note("Use Redis", { by: "claude" })] });
    const ids = [saved?.id ?? ""];
    yield* memory.drop({ ids });
    yield* memory.drop({ ids });
    expect(yield* memory.save({ project, notes: [note("use redis")] })).toEqual([]);
    expect(yield* memory.list({ project })).toEqual([]);
    expect(yield* Effect.flip(memory.confirm({ ids }))).toMatchObject({ reason: "notFound" });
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
    expect(yield* runWriter(database, project.folder, "crash")).toBe("SIGKILL");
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
