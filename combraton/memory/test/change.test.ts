import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { ProjectMemory } from "../src/index.ts";
import { killed, layerMemory, makeFolder, note, put, runWriter } from "./support.ts";

const inMemory = Effect.provide(layerMemory(":memory:"));

/** A project with one note of an agent, and what is in its memory. */
const oneNote = Effect.gen(function* () {
  const project = { id: "project-1", folder: yield* makeFolder };
  put(project, "a.ts", "a");
  const memory = yield* ProjectMemory;
  const source = { runId: "run", stepId: "step" };
  const first = note("use paypal", { by: "codex", files: ["a.ts"], source });
  const [old] = yield* memory.save({ project, notes: [first] });
  const texts = Effect.map(memory.list({ project }), (all) => all.map((one) => one.memory.text));
  return { project, memory, old, id: old?.id ?? "", texts };
});

it.live("keeps a new text as the person's, and drops the old one", () =>
  Effect.gen(function* () {
    const { project, memory, old, id, texts } = yield* oneNote;
    put(project, "b.ts", "abc");
    const changed = yield* memory.change({ project, id, text: " Use Stripe ", files: ["b.ts"] });
    expect(changed).toEqual({
      id: expect.not.stringMatching(id),
      kind: "decision",
      text: "Use Stripe",
      by: "person",
      confirmed: true,
      source: old?.source,
      files: [{ path: "b.ts", hash: expect.stringMatching(/^ba7816bf/) }],
      savedAt: expect.any(String),
    });
    expect(yield* texts).toEqual(["Use Stripe"]);

    // And back to the first text, which was dropped.
    const back = yield* memory.change({ project, id: changed.id, text: "use paypal", files: [] });
    expect(back).toMatchObject({ id, text: "use paypal", by: "person", files: [] });
    expect(yield* texts).toEqual(["use paypal"]);
  }).pipe(Effect.scoped, inMemory),
);

it.live("a new spelling is the same note, and finds it still", () =>
  Effect.gen(function* () {
    const { project, memory, id, texts } = yield* oneNote;
    const changed = yield* memory.change({ project, id, text: "Use  PayPal", files: ["a.ts"] });
    expect(changed).toMatchObject({ id, text: "Use  PayPal", by: "person", confirmed: true });
    expect(yield* texts).toEqual(["Use  PayPal"]);
    const { text } = yield* memory.ask({ project, goal: "paypal", files: [], givenTo: null });
    expect(text).toContain('"Use PayPal"');
  }).pipe(Effect.scoped, inMemory),
);

it.live("takes the place of a note that has the new text already", () =>
  Effect.gen(function* () {
    const { project, memory, id, texts } = yield* oneNote;
    const [other] = yield* memory.save({ project, notes: [note("Use Stripe", { by: "claude" })] });
    const changed = yield* memory.change({ project, id, text: "Use Stripe", files: [] });
    expect(changed).toMatchObject({ id: other?.id, confirmed: true });
    expect(yield* texts).toEqual(["Use Stripe"]);
  }).pipe(Effect.scoped, inMemory),
);

it.live(
  "changes nothing for an unknown note, one of another project, a dropped one or no text",
  () =>
    Effect.gen(function* () {
      const { project, memory, id, texts } = yield* oneNote;
      const change = { project, id, text: "Use Stripe", files: [] };
      const reasonOf = (input: typeof change) =>
        Effect.map(Effect.flip(memory.change(input)), (error) => error.reason);
      expect(yield* reasonOf({ ...change, id: "unknown" })).toBe("notFound");
      expect(yield* reasonOf({ ...change, project: { ...project, id: "project-2" } })).toBe(
        "notFound",
      );
      expect(yield* reasonOf({ ...change, text: "  " })).toBe("failed");
      expect(yield* texts).toEqual(["use paypal"]);
      yield* memory.drop({ ids: [id] });
      expect(yield* reasonOf(change)).toBe("notFound");
      expect(yield* texts).toEqual([]);
    }).pipe(Effect.scoped, inMemory),
);

it.live("a crash in the middle of a change leaves the old note as it was", () =>
  Effect.gen(function* () {
    const database = `${yield* makeFolder}/memory.sqlite`;
    yield* Effect.gen(function* () {
      const { project, memory, old, id } = yield* oneNote;
      expect(yield* runWriter(database, project.folder, "crash in a change", id)).toBe(killed);
      const all = yield* memory.list({ project });
      expect(all.map((entry) => entry.memory)).toEqual([old]);
      yield* memory.change({ project, id, text: "Use Stripe", files: [] });
    }).pipe(Effect.provide(layerMemory(database)));
  }).pipe(Effect.scoped),
);
