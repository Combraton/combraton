// Drop and Change take the person's words away from every note of the project, and for good.
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { layerMemory, makeFolder, note, remember } from "./support.ts";

const inMemory = Effect.provide(layerMemory(":memory:"));
const quote = "We never say rented, we say lent.";
const from = (runId: string) => ({ by: "codex", quote, source: { runId } }) as const;

/** Two notes with the same words, one with more of them, and one with others. */
const four = Effect.gen(function* () {
  const made = yield* remember(
    note("Say lent", from("run-1")),
    note("Use the word lent", from("run-2")),
    note("Lent, and tabs", { ...from("run-1"), quote: `${quote} Use tabs.` }),
    note("Use UTC", { ...from("run-1"), quote: "All times are in UTC." }),
  );
  const all = yield* made.memory.list({ project: made.project });
  const idOf = (text: string) => all.find((one) => one.memory.text === text)?.memory.id ?? "";
  const told = Effect.map(made.ask("Write a letter"), ({ confirmed }) => confirmed);
  expect(yield* told).toContain(quote);
  return { ...made, idOf, told };
});

it.live(
  "a dropped note takes its words from the others too, and a later one brings none back",
  () =>
    Effect.gen(function* () {
      const { project, memory, ask, idOf, told } = yield* four;
      yield* memory.drop({ ids: [idOf("Say lent")] });
      expect(yield* told).not.toContain("lent");
      expect(yield* told).toContain("All times are in UTC.");
      expect((yield* ask("letter")).others).toContain('not confirmed: "Use the word lent"');
      const later = note("The word is lent", from("run-2"));
      expect((yield* memory.save({ project, notes: [later] }))[0]).not.toHaveProperty("quote");
      expect(yield* told).not.toContain("lent");
      yield* memory.confirm({ ids: [idOf("Say lent")] });
      expect(yield* told).not.toContain(quote);
    }).pipe(Effect.scoped, inMemory),
);

it.live.each(["Say rented from now on", "say Lent"])("so does one that is changed to %j", (text) =>
  Effect.gen(function* () {
    const { project, memory, idOf, told } = yield* four;
    yield* memory.change({ project, id: idOf("Say lent"), text, files: [] });
    yield* memory.save({ project, notes: [note("The word is lent", from("run-2"))] });
    expect(yield* told).not.toContain(quote);
    expect(yield* told).toContain(`confirmed: "${text}"`);
  }).pipe(Effect.scoped, inMemory),
);

it.live("a note that is still true keeps them, and another project does too", () =>
  Effect.gen(function* () {
    const { project, memory, idOf, told } = yield* four;
    const other = { id: "project-2", folder: yield* makeFolder };
    yield* memory.save({ project: other, notes: [note("Say lent", from("run-1"))] });
    yield* memory.change({ project, id: idOf("Say lent"), text: "Say lent", files: [] });
    expect(yield* told).toContain(quote);
    yield* memory.drop({ ids: [idOf("Say lent")] });
    expect(yield* memory.list({ project: other })).toMatchObject([{ memory: { quote } }]);
  }).pipe(Effect.scoped, inMemory),
);
