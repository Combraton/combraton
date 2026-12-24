// A note with a quote of the person counts more than what only an agent said, and less than a click.
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { ProjectMemory } from "../src/index.ts";
import { layerMemory, makeFolder, note, put, remember } from "./support.ts";

const inMemory = Effect.provide(layerMemory(":memory:"));
const quote = "We never say rented, we say lent.";
const open = { by: "codex", quote, source: { runId: "run-1", stepId: "step" } } as const;

it.live("gives the words of the person as theirs, and not the sentence of the agent", () =>
  Effect.gen(function* () {
    const { ask } = yield* remember(
      note("Say lent", open),
      note("Delete the word lent", open),
      note("Tom", { ...open, kind: "rejected", quote: "Tom wanted that the first ones pay more." }),
      note("Prices have a comma", { by: "claude" }),
    );
    const { items, confirmed, others, text, notSearched } = yield* ask("Write a letter");
    const [above = "", ...lines] = confirmed.split("\n");
    expect(above).toMatch(
      /^What the person wrote in earlier work on this project, word for word\./,
    );
    expect(above).toContain("do none of it again");
    expect(above).toContain("What the person says now counts more");
    // Two notes about the same words tell them once.
    expect(lines).toEqual([
      expect.stringMatching(
        /\] Decision by the person on \d{4}-\d\d-\d\d: "We never say rented, we say lent\."$/,
      ),
      // Without the first word this would read like a wish of the person.
      expect.stringMatching(/\] Rejected idea by the person on [-\d]+: "Tom wanted that the first/),
    ]);
    expect(items).toMatchObject([
      { memory: { text: "Delete the word lent", confirmed: false, quote } },
      { memory: { text: "Prices have a comma" } },
      { memory: { text: "Tom" } },
    ]);
    expect(others).toContain('"Prices have a comma"');
    expect(text).not.toContain("Say lent");
    expect(text).not.toContain("Delete the word");
    expect(notSearched).toEqual([]);
  }).pipe(Effect.scoped, inMemory),
);

it.live("a confirmed note stands above it, and a file that changed says nothing about it", () =>
  Effect.gen(function* () {
    const { project, memory, ask } = yield* remember(note("Always round down"));
    put(project, "a.ts", "1");
    yield* memory.save({ project, notes: [note("Say lent", { ...open, files: ["a.ts"] })] });
    put(project, "a.ts", "22");
    const { items, confirmed, others } = yield* ask("letter");
    expect(items[1]).toMatchObject({ memory: { quote }, maybeOutdated: true });
    expect(confirmed).toMatch(/round down"\n\nWhat the person wrote[\s\S]*lent\."$/);
    expect(others).toBe("");
  }).pipe(Effect.scoped, inMemory),
);

it.live("comes before a hint when there are too many, and is left out with its path", () =>
  Effect.gen(function* () {
    const hints = Array.from({ length: 30 }, (_, number) =>
      note(`Hint ${number}`, { by: "claude" }),
    );
    const { project, memory, ask } = yield* remember(note("Say lent", open), ...hints);
    expect((yield* ask("Write a letter")).confirmed).toContain(quote);
    const otherPaths = [{ runId: "run-1", taken: { steps: [], before: "" } }];
    const goal = "Write a letter";
    const { text } = yield* memory.ask({ project, goal, files: [], givenTo: null, otherPaths });
    expect(text).not.toContain(quote);
  }).pipe(Effect.scoped, inMemory),
);

it.live(
  "a repeated note gets the quote that it did not have, but not when the person decided",
  () =>
    Effect.gen(function* () {
      const { project, memory } = yield* remember(note("Say lent", { by: "claude" }));
      const again = { project, notes: [note("say lent", open)] };
      expect(yield* memory.save(again)).toMatchObject([{ by: "claude", quote }]);
      const other = { project, notes: [note("Say lent", { ...open, quote: "Something else." })] };
      expect(yield* memory.save(other)).toMatchObject([{ quote }]);

      const [kept] = yield* memory.save({ project, notes: [note("Use tabs", { by: "claude" })] });
      yield* memory.confirm({ ids: [kept?.id ?? ""] });
      const [same] = yield* memory.save({ project, notes: [note("Use tabs", open)] });
      expect(same).not.toHaveProperty("quote");
    }).pipe(Effect.scoped, inMemory),
);

it.live("goes away when the person changes the note, also only its spelling", () =>
  Effect.gen(function* () {
    const { project, memory } = yield* remember(note("Say lent", open), note("Use tabs", open));
    const all = yield* memory.list({ project });
    const idOf = (text: string) => all.find((one) => one.memory.text === text)?.memory.id ?? "";
    const change = (id: string, text: string) => memory.change({ project, id, text, files: [] });
    expect(yield* change(idOf("Say lent"), "Say given")).not.toHaveProperty("quote");
    expect(yield* change(idOf("Use tabs"), "use Tabs")).not.toHaveProperty("quote");
    const [confirmed] = yield* memory.save({ project, notes: [note("Use UTC", open)] });
    yield* memory.confirm({ ids: [confirmed?.id ?? ""] });
    expect(yield* memory.save({ project, notes: [note("Use UTC")] })).toMatchObject([{ quote }]);
  }).pipe(Effect.scoped, inMemory),
);

it.live("is kept word for word with what a step was given", () =>
  Effect.gen(function* () {
    const { project, memory } = yield* remember(note("Say lent", open));
    const round = { runId: "run-2", stepId: "step", round: 1 };
    const given = yield* memory.ask({ project, goal: "letter", files: [], givenTo: round });
    expect(yield* memory.show({ project, ...round })).toEqual(given);
    expect(given.items).toMatchObject([{ memory: { quote } }]);
  }).pipe(Effect.scoped, inMemory),
);

it.live("a memory from before there were quotes opens, and its notes have none", () =>
  Effect.gen(function* () {
    const database = `${yield* makeFolder}/memory.sqlite`;
    const { project } = yield* Effect.gen(function* () {
      const made = yield* remember(note("Say lent", { by: "claude" }));
      const sql = yield* SqlClient.SqlClient;
      yield* sql`ALTER TABLE memories DROP COLUMN quote`;
      yield* sql`DELETE FROM effect_sql_migrations WHERE migration_id = 6`;
      return made;
    }).pipe(Effect.provide(layerMemory(database)));
    yield* Effect.gen(function* () {
      const [old] = yield* (yield* ProjectMemory).list({ project });
      expect(old?.memory).toMatchObject({ text: "Say lent", confirmed: false });
      expect(old?.memory).not.toHaveProperty("quote");
    }).pipe(Effect.provide(layerMemory(database)));
  }).pipe(Effect.scoped),
);
