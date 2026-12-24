import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { layerMemory, note, remember } from "./support.ts";

const inMemory = Effect.provide(layerMemory(":memory:"));

/** A project with one note of an agent. `kept` says what became of notes, `texts` what is there. */
const oneNote = Effect.gen(function* () {
  const first = note("Use tabs", { by: "codex" });
  const { project, memory } = yield* remember(first);
  const [listed] = yield* memory.list({ project });
  const kept = (...ids: readonly string[]) =>
    Effect.map(memory.find({ ids }), (found) =>
      ids.map((id) => (found.has(id) ? (found.get(id)?.text ?? null) : "never had it")),
    );
  const texts = Effect.map(memory.list({ project }), (all) => all.map((one) => one.memory.text));
  return { project, memory, id: listed?.memory.id ?? "", first, kept, texts };
});

it.live("tells a dropped note from one that memory never had", () =>
  Effect.gen(function* () {
    const { memory, id, kept } = yield* oneNote;
    expect(yield* kept(id, "unknown")).toEqual(["Use tabs", "never had it"]);
    yield* memory.drop({ ids: [id] });
    expect(yield* kept("unknown", id)).toEqual(["never had it", null]);
    yield* memory.confirm({ ids: [id] });
    expect(yield* kept(id)).toEqual(["Use tabs"]);
  }).pipe(Effect.scoped, inMemory),
);

it.live(
  "finds the person's words in place of a note, and Keep does not bring the old ones back",
  () =>
    Effect.gen(function* () {
      const { project, memory, id, first, kept, texts } = yield* oneNote;
      const change = (from: string, text: string) =>
        Effect.map(memory.change({ project, id: from, text, files: [] }), (changed) => changed.id);
      const second = yield* change(id, "Use spaces");
      const third = yield* change(second, "Use two spaces");
      const now = "Use two spaces";
      expect(yield* kept(id, second, third)).toEqual([now, now, now]);
      // An old receipt still offers the old note. An agent may write it down again.
      yield* memory.confirm({ ids: [id, second] });
      yield* memory.save({ project, notes: [first] });
      expect(yield* texts).toEqual(["Use two spaces"]);
      yield* memory.drop({ ids: [third] });
      yield* memory.confirm({ ids: [id] });
      expect(yield* kept(id)).toEqual([null]);
      expect(yield* texts).toEqual([]);

      // Only words of the person bring it back, and then it is a note of its own again.
      yield* memory.save({ project, notes: [note("Use tabs")] });
      expect(yield* kept(id, second)).toEqual(["Use tabs", null]);
    }).pipe(Effect.scoped, inMemory),
);

it.live("going back to the first words ends at the words that count now", () =>
  Effect.gen(function* () {
    const { project, memory, id, kept } = yield* oneNote;
    const changed = yield* memory.change({ project, id, text: "Use spaces", files: [] });
    yield* memory.change({ project, id: changed.id, text: "Use tabs", files: [] });
    expect(yield* kept(id, changed.id)).toEqual(["Use tabs", "Use tabs"]);
  }).pipe(Effect.scoped, inMemory),
);
