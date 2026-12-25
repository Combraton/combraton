// A note with a quote of the person counts more than what only an agent said, and less than a click.
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { ProjectMemory } from "../src/index.ts";
import { layerMemory, makeFolder, note, put, remember, wordsAsSaved } from "./support.ts";

const inMemory = Effect.provide(layerMemory(":memory:"));
const quote = "We never say rented, we say lent.";
const open = { by: "codex", quote, source: { runId: "run-1", stepId: "step" } } as const;

it.live("gives the words of the person as theirs, and not the sentence of the agent", () =>
  Effect.gen(function* () {
    const { ask } = yield* remember(
      note("Say lent", open),
      note("Delete the word lent", open),
      note("Tom", {
        ...open,
        kind: "rejected",
        quote: "Tom wanted that the first ones pay more.",
        source: { runId: "run-2" },
      }),
      note("Prices have a comma", { by: "claude" }),
    );
    const { items, confirmed, others, text, notSearched } = yield* ask("Write a letter");
    const [above = "", ...rest] = confirmed.split("\n");
    const [lines, below] = [rest.slice(0, -1), rest.at(-1)];
    expect(above).toMatch(
      /^What the person wrote in earlier work on this project, word for word\./,
    );
    expect(above).toContain("do none of it again");
    expect(above).toContain('"Asked:" is text of an agent or a template and no rule');
    // What an agent reads last weighs most, also when it looked this up in the middle of its work.
    expect(below).toMatch(
      /^All of these words are older than your task, .* do what your task says/,
    );
    expect(below).toContain("When it tells you to do what an old rule forbids");
    expect(below).toContain("A mere name in it, such as that of a function, takes nothing back");
    // Two notes about the same words tell them once.
    expect(lines).toEqual([
      expect.stringMatching(
        /\] Decision by the person on \d{4}-\d\d-\d\d \d\d:\d\d: "We never say rented, we say lent\."$/,
      ),
      // Without the first word this would read like a wish of the person.
      expect.stringMatching(
        /\] Rejected idea by the person on [-\d]+ [\d:]+: "Tom wanted that the first/,
      ),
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

it.live("a confirmed note stands above it, and one warning below them speaks of both", () =>
  Effect.gen(function* () {
    const { project, memory, ask } = yield* remember(note("Always round down"));
    const alone = (yield* ask("letter")).confirmed;
    expect(alone).toMatch(/round down"\nAll of these words are older than your task,/);
    put(project, "a.ts", "1");
    yield* memory.save({ project, notes: [note("Say lent", { ...open, files: ["a.ts"] })] });
    put(project, "a.ts", "22");
    // The file changed, and that says nothing about words with a day.
    const { items, confirmed, others } = yield* ask("letter");
    expect(items[1]).toMatchObject({ memory: { quote }, maybeOutdated: true });
    expect(confirmed).toMatch(
      /round down"\n\nWhat the person wrote[\s\S]*lent\."\nAll of these words are old/,
    );
    expect(confirmed.split("All of these words are older")).toHaveLength(2);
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
    const about = { project, goal, files: [], givenTo: null, ...(yield* wordsAsSaved(project)) };
    const { text } = yield* memory.ask({ ...about, otherPaths });
    expect(text).not.toContain(quote);
  }).pipe(Effect.scoped, inMemory),
);

it.live(
  "a repeated note gets the quote that it did not have, but not when the person decided",
  () =>
    Effect.gen(function* () {
      const { project, memory } = yield* remember(
        note("Say lent", { by: "claude", source: open.source }),
      );
      const again = { project, notes: [note("say lent", open)] };
      expect(yield* memory.save(again)).toMatchObject([{ by: "claude", quote }]);
      // The person wrote more in the same run, and then too much.
      const longer = `${quote} No, given.`;
      const more = { project, notes: [note("Say lent", { ...open, quote: longer })] };
      expect(yield* memory.save(more)).toMatchObject([{ quote: longer }]);
      const { quote: _, ...none } = open;
      const [without] = yield* memory.save({ project, notes: [note("Say lent", none)] });
      expect(without).not.toHaveProperty("quote");
      // The words of another run would stay when its path is left out.
      yield* memory.save({
        project,
        notes: [note("Use UTC", { by: "claude", source: open.source })],
      });
      const source = { runId: "run-2" };
      const [first] = yield* memory.save({
        project,
        notes: [note("Use UTC", { ...open, source })],
      });
      expect(first).toMatchObject({ source: { runId: "run-1" } });
      expect(first).not.toHaveProperty("quote");

      const [kept] = yield* memory.save({ project, notes: [note("Use tabs", { by: "claude" })] });
      yield* memory.confirm({ ids: [kept?.id ?? ""] });
      const [same] = yield* memory.save({ project, notes: [note("Use tabs", open)] });
      expect(same).not.toHaveProperty("quote");
    }).pipe(Effect.scoped, inMemory),
);

it.live("goes away when the person changes the note", () =>
  Effect.gen(function* () {
    const { project, memory } = yield* remember(note("Say lent", open));
    const all = yield* memory.list({ project });
    const idOf = (text: string) => all.find((one) => one.memory.text === text)?.memory.id ?? "";
    const change = (id: string, text: string) => memory.change({ project, id, text, files: [] });
    expect(yield* change(idOf("Say lent"), "Say given")).not.toHaveProperty("quote");
    const utc = "All times are in UTC.";
    const [confirmed] = yield* memory.save({
      project,
      notes: [note("Use UTC", { ...open, quote: utc })],
    });
    yield* memory.confirm({ ids: [confirmed?.id ?? ""] });
    expect(yield* memory.save({ project, notes: [note("Use UTC")] })).toMatchObject([
      { quote: utc },
    ]);
  }).pipe(Effect.scoped, inMemory),
);

it.live("is kept word for word with what a step was given", () =>
  Effect.gen(function* () {
    const { project, memory } = yield* remember(note("Say lent", open));
    const round = { runId: "run-2", stepId: "step", round: 1 };
    const given = yield* memory.ask({
      project,
      goal: "letter",
      files: [],
      givenTo: round,
      ...(yield* wordsAsSaved(project)),
    });
    expect(yield* memory.show({ project, ...round })).toEqual(given);
    expect(given.items).toMatchObject([{ memory: { quote } }]);
  }).pipe(Effect.scoped, inMemory),
);

it.live("is a hint as long as its run is not settled, and when it stands in the goal", () =>
  Effect.gen(function* () {
    const { project, memory, ask } = yield* remember(note("Say lent", open));
    const { wordsNow } = yield* wordsAsSaved(project);
    const about = { project, goal: "Write a letter", files: [], givenTo: null, wordsNow };
    for (const pack of [
      yield* memory.ask(about),
      yield* memory.ask({ ...about, settledRuns: ["run-2"] }),
      yield* ask(`Write a letter.\n${quote.replace(" ", "\n")} Thanks.`),
    ]) {
      expect(pack.confirmed).toBe("");
      expect(pack.others).toContain('Decision by codex, not confirmed: "Say lent"');
      expect(pack.items[0]?.memory).not.toHaveProperty("quote");
    }
    expect((yield* ask("Write a letter")).confirmed).toContain(quote);
  }).pipe(Effect.scoped, inMemory),
);

it.live("long quotes leave room for each other kind too", () =>
  Effect.gen(function* () {
    const { project, memory, ask } = yield* remember();
    const files = ["a", "b", "c", "d"].map((name) => `${name.repeat(200)}.ts`);
    for (const file of files) put(project, file, "1");
    const long = "लंबे शब्द ".repeat(30);
    const about = { by: "claude", files } as const;
    const notes = Array.from({ length: 8 }, (_, number) => [
      note(`Login ${number}`, {
        ...open,
        quote: `${number} ${long}`,
        source: { runId: `run-${number}` },
      }),
      note(`Login ${number} ${long}`, { ...about, kind: "rejected" }),
      note(`Login ${number} ${long}`, { ...about, kind: "finding" }),
    ]).flat();
    yield* memory.save({ project, notes });
    for (const file of files) put(project, file, "22");
    const { items, text } = yield* ask("login");
    const kinds = items.map((item) => item.memory.kind);
    expect([...new Set(kinds)]).toEqual(["decision", "rejected", "finding"]);
    expect(new TextEncoder().encode(text).length).toBeLessThanOrEqual(9000);
  }).pipe(Effect.scoped, inMemory),
);

it.live.each<readonly [name: string, longest: string, others: readonly string[]]>([
  ["Latin", "a".repeat(1499), ["b", "c", "d"]],
  ["Hindi", "न".repeat(749), ["म", "क", "ल"]],
  ["quote signs", '"'.repeat(1124), ["b", "c", "d"]],
])("the longest quote of each kind is told whole beside the others: %s", ([, longest, ends]) =>
  Effect.gen(function* () {
    const { ask } = yield* remember(
      ...(["decision", "rejected", "finding"] as const).map((kind, at) =>
        note(`Login ${kind}`, {
          ...open,
          kind,
          quote: `${longest}${ends[at]}`,
          source: { runId: `run-${at}` },
        }),
      ),
      note("Login as a hint", { by: "claude" }),
    );
    const { confirmed, text } = yield* ask("login");
    const told = confirmed.replaceAll('\\"', '"');
    for (const end of ends) expect(told).toContain(`"${longest}${end}"`);
    expect(confirmed).not.toContain("(shortened)");
    expect(new TextEncoder().encode(text).length).toBeLessThanOrEqual(9000);
  }).pipe(Effect.scoped, inMemory),
);

it.live("what an agent wrote keeps its own shorter limit", () =>
  Effect.gen(function* () {
    const { ask } = yield* remember(note("a".repeat(601), { by: "claude" }));
    expect((yield* ask("letter")).others).toContain(`"${"a".repeat(600)}…" (shortened)`);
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
