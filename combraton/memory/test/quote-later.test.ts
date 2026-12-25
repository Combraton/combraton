// What happens to the words of the person behind a note: later ones, dropped ones, and the same note again.
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { asQuote } from "../src/index.ts";
import { layerMemory, note, remember } from "./support.ts";

const inMemory = Effect.provide(layerMemory(":memory:"));
const from = (runId: string) => ({ runId, stepId: "step", workId: `work of ${runId}` });
const by = (runId: string, quote: string) => ({ by: "codex", quote, source: from(runId) }) as const;
const down = "Round all prices down.";
const question = { asked: "Which database?", text: "Postgres" };

it.live.each([
  ["nothing later", new Map(), down],
  [
    "later words",
    new Map([["run-1", ["No, up.", "Thanks."]]]),
    `${down} [Later:] No, up. [Later:] Thanks.`,
  ],
  ["words that nobody can read", new Map([["run-1", null]]), undefined],
  ["too many", new Map([["run-1", ["a".repeat(1480)]]]), undefined],
] as const)("a quote with %s", ([, later, quote]) =>
  Effect.gen(function* () {
    const { project, memory } = yield* remember(note("Rounding", by("run-1", down)));
    const asked: (readonly string[])[] = [];
    const { items } = yield* memory.ask({
      project,
      goal: "prices",
      files: [],
      givenTo: null,
      settledRuns: ["run-1"],
      laterWords: (runIds) => {
        asked.push(runIds);
        return Effect.succeed(later);
      },
    });
    expect(items[0]?.memory.quote).toBe(quote);
    expect(asked).toEqual([["run-1"]]);
  }).pipe(Effect.scoped, inMemory),
);

describe("words that the person dropped", () => {
  const dropped = asQuote([{ text: down }, { text: "No ORM." }, question]);
  it.live.each<readonly [string, string]>([
    ["the same goal with another message", asQuote([{ text: down }, { text: "Mind the logs." }])],
    ["a goal that has it in it", `Mend the shop. ${down}`],
    [
      "another goal with a short message of it",
      asQuote([{ text: "Tidy up." }, { text: "No ORM." }]),
    ],
    ["another goal with the same answer", asQuote([{ text: "Tidy up." }, question])],
  ])("do not come back with %s", ([, quote]) =>
    Effect.gen(function* () {
      const { project, memory } = yield* remember(
        note("Rounding", by("run-1", dropped)),
        note("Before", by("run-2", quote)),
      );
      const all = yield* memory.list({ project });
      const id = all.find((one) => one.memory.text === "Rounding")?.memory.id ?? "";
      yield* memory.drop({ ids: [id] });
      const [after] = yield* memory.save({ project, notes: [note("After", by("run-3", quote))] });
      const [before] = yield* memory.save({ project, notes: [note("Other", { by: "codex" })] });
      expect(after).not.toHaveProperty("quote");
      expect(before).not.toHaveProperty("quote");
      const left = yield* memory.list({ project });
      expect(left.map(({ memory }) => memory.quote)).toEqual([undefined, undefined, undefined]);
    }).pipe(Effect.scoped, inMemory),
  );

  it.live("leave words alone that only share a short part or the question", () =>
    Effect.gen(function* () {
      const { project, memory } = yield* remember(note("Rounding", by("run-1", dropped)));
      const [{ memory: first } = { memory: null }] = yield* memory.list({ project });
      yield* memory.drop({ ids: [first?.id ?? ""] });
      const quote = asQuote([{ text: "Tidy up. No ORM. Go." }, { ...question, text: "MySQL" }]);
      const saved = yield* memory.save({ project, notes: [note("Two", by("run-2", quote))] });
      expect(saved).toMatchObject([{ quote }]);
    }).pipe(Effect.scoped, inMemory),
  );
});

const early = "2000-01-01T00:00:00.000Z";
const late = "2999-01-01T00:00:00.000Z";
it.live.each<[string, string | null, { startedAt: string; branchedFrom: string | null } | null]>([
  ["takes the words of a later run that is done", "run-2", { startedAt: late, branchedFrom: null }],
  ["keeps its words when that run is not done", "run-1", null],
  ["keeps them when that run began before", "run-1", { startedAt: early, branchedFrom: null }],
  ["keeps them from a second path", "run-1", { startedAt: late, branchedFrom: "run-1" }],
])("the same note again %s", ([, runId, doneRun]) =>
  Effect.gen(function* () {
    const { project, memory } = yield* remember(note("Rounding", by("run-1", down)));
    const up = "Round all prices up.";
    const again = note("rounding", { ...by("run-2", up), by: "claude" });
    const [saved] = yield* memory.save({ project, notes: [again], doneRun });
    const isNew = runId === "run-2";
    expect(saved).toMatchObject({
      quote: isNew ? up : down,
      by: isNew ? "claude" : "codex",
      source: { runId },
    });
    // Without words of the person, a done run changes nothing.
    const none = note("Rounding", { by: "claude", source: from("run-3") });
    const done = { startedAt: late, branchedFrom: null };
    expect(yield* memory.save({ project, notes: [none], doneRun: done })).toEqual([saved]);
  }).pipe(Effect.scoped, inMemory),
);
