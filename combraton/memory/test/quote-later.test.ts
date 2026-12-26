// Which words of the person stand behind a note: always those of now, also when it is saved again.
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import type { WordsOfRun } from "../src/index.ts";
import { layerMemory, note, remember } from "./support.ts";

const inMemory = Effect.provide(layerMemory(":memory:"));
const from = (runId: string) => ({ runId, stepId: "step", workId: `work of ${runId}` });
const by = (runId: string, quote: string) => ({ by: "codex", quote, source: from(runId) }) as const;
const early = "2000-01-01T00:00:00.000Z";
const late = "2999-01-01T00:00:00.000Z";
const down = "Round all prices down.";

it.live.each<readonly [string, ReadonlyMap<string, WordsOfRun>, string | undefined]>([
  [
    "the words as they are now",
    new Map([["run-1", { text: `${down} No, up.`, at: late }]]),
    `${down} No, up.`,
  ],
  ["none that nobody can tell", new Map(), undefined],
])("an agent is told %s, and never the ones that were saved", ([, words, quote]) =>
  Effect.gen(function* () {
    const { project, memory } = yield* remember(note("Rounding", by("run-1", down)));
    const asked: (readonly string[])[] = [];
    const { items } = yield* memory.ask({
      project,
      goal: "prices",
      files: [],
      givenTo: null,
      settledRuns: ["run-1", "run-2"],
      wordsNow: (runIds) => {
        asked.push(runIds);
        return Effect.succeed(words);
      },
    });
    expect(items[0]?.memory.quote).toBe(quote);
    // Beside them stands the time of the last word, and not the one of the note.
    expect(items[0]?.memory.savedAt === late).toBe(quote !== undefined);
    // Reading a run takes time, so nobody is asked about one without a note here.
    expect(asked).toEqual([["run-1"]]);
  }).pipe(Effect.scoped, inMemory),
);

it.live("the newest words stand first, and the same words twice have their newest time", () =>
  Effect.gen(function* () {
    const up = "Round all prices up.";
    const { project, memory } = yield* remember(
      note("One", by("run-1", down)),
      note("Two", by("run-2", up)),
      note("Three", by("run-3", down)),
    );
    const at = (day: number) => `2026-12-0${day}T10:00:00.000Z`;
    const words = new Map([
      ["run-1", { text: down, at: at(1) }],
      ["run-2", { text: up, at: at(2) }],
      ["run-3", { text: down, at: at(3) }],
    ]);
    const { confirmed } = yield* memory.ask({
      project,
      goal: "prices",
      files: [],
      givenTo: null,
      settledRuns: [...words.keys()],
      wordsNow: () => Effect.succeed(words),
    });
    const lines = [...confirmed.matchAll(/ on 2026-12-0(\d) 10:00: "(.*)"$/gmu)];
    expect(lines.map(([, day, text]) => [day, text])).toEqual([
      ["3", down],
      ["2", up],
    ]);
  }).pipe(Effect.scoped, inMemory),
);

it.live("when the room is short, only older words are cut, and none that are older are told", () =>
  Effect.gen(function* () {
    const numbers = [1, 2, 3, 4, 5, 6, 7, 8];
    // The note with the newest words is the oldest one. The two oldest are short and would still fit.
    const long = (number: number) => `Rule ${number}. ${"a".repeat(number > 6 ? 20 : 1300)}`;
    const { project, memory } = yield* remember(
      ...numbers.map((number) => {
        const kind = number % 2 === 0 ? "rejected" : "decision";
        return note(`Note ${number}`, { ...by(`run-${number}`, long(number)), kind });
      }),
    );
    const words = new Map(
      numbers.map((number) => [
        `run-${number}`,
        { text: long(number), at: `2026-12-0${9 - number}T10:00:00.000Z` },
      ]),
    );
    const { confirmed, notSearched } = yield* memory.ask({
      project,
      goal: "prices",
      files: [],
      givenTo: null,
      settledRuns: [...words.keys()],
      wordsNow: () => Effect.succeed(words),
    });
    const told = [...confirmed.matchAll(/"Rule (\d)\./gu)].map(([, number]) => Number(number));
    expect(told.length).toBeGreaterThan(2);
    expect(told).toEqual(numbers.slice(0, told.length));
    expect(notSearched[0]).toContain(`${8 - told.length} more notes`);
  }).pipe(Effect.scoped, inMemory),
);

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
