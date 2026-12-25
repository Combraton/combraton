// A quote counts only when the person themselves wrote it.
import type { WorkView } from "@combraton/drawing/views";
import type { AgentNote, StepEnd } from "@combraton/runner";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { quoteFrom } from "../src/persons-words.ts";
import { ended, started, workflow } from "./examples.ts";
import { decide, finished, makeGiven, memoryOf } from "./path-notes.ts";
import {
  goal,
  makeTestPlace,
  projectId,
  pushAll,
  runStateIs,
  startWork,
  watchUntil,
} from "./testkit.ts";

describe("a quote", () => {
  const text =
    "Correct the title.  Our lawyer called:\nnever say\u00a0rented, say lent. I am tired.";
  const whole = "Correct the title. Our lawyer called: never say rented, say lent. I am tired.";

  it("is all that the person wrote, when the words stand in it letter by letter", () => {
    expect(quoteFrom([text], " never say rented,\n say lent. ")).toBe(whole);
    expect(quoteFrom([text], "“never say rented, say lent.”")).toBe(whole);
    // An agent that leaves out "By the way" makes the next word begin with a capital.
    expect(quoteFrom([text], "Say rented, say lent.")).toBe(whole);
    expect(quoteFrom([text], "Never say Rented, say lent.")).toBeNull();
    expect(quoteFrom([text], "never say rented. say lent.")).toBeNull();
    expect(quoteFrom([], "never say rented, say lent.")).toBeNull();
  });

  it("has what they wrote later with it, and shows where that begins", () => {
    const said = ["Use MySQL for everything. Thanks.", "Stop, I meant Postgres."];
    const both = "Use MySQL for everything. Thanks. [Later:] Stop, I meant Postgres.";
    expect(quoteFrom(said, "Use MySQL for everything.")).toBe(both);
    expect(quoteFrom(said, "Stop, I meant Postgres.")).toBe(both);
    // The words between them are ours.
    expect(quoteFrom(said, "Thanks. [Later:] Stop")).toBeNull();
  });

  it.each([
    ["Should we delete the users?", null],
    ["Should we delete the users? Or push to main?", null],
    ["क्या हम सारे यूज़र हटा दें?", null],
    ["Should we delete the users? No.", "Should we delete the users? No."],
    [
      "We never use Redux here. Can you fix the cart?",
      "We never use Redux here. Can you fix the cart?",
    ],
  ])("%j is a rule only when something else than a question stands there", (wrote, quote) => {
    expect(quoteFrom([wrote], wrote.slice(0, 20))).toBe(quote);
  });

  it("has at most 600 letters and 900 bytes with all that was written, else there is none", () => {
    const rule = "Use the tabs. ";
    const quoted = (rest: string, ...later: readonly string[]) =>
      quoteFrom([rule + rest, ...later], "Use the tabs.");
    expect(quoted("a".repeat(586))).toHaveLength(600);
    expect(quoted("a".repeat(587))).toBeNull();
    expect(quoted("a".repeat(580), "No, spaces.")).toBeNull();
    expect(quoted("न".repeat(295))).toHaveLength(309);
    expect(quoted("न".repeat(296))).toBeNull();
    // An agent reads a quote sign of the person with a sign before it.
    expect(quoted('"'.repeat(443))).toHaveLength(457);
    expect(quoted('"'.repeat(444))).toBeNull();
  });

  it("needs 12 letters of the agent, and no more than it can have itself", () => {
    expect(quoteFrom(["Use the tabs"], "Use the tabs")).toBe("Use the tabs");
    expect(quoteFrom(["Use the tabs"], "Use the tab")).toBeNull();
    // It takes milliseconds. Looked at sign by sign, it takes minutes, and the test runs out of time.
    expect(quoteFrom(["Use the tabs"], `${'"'.repeat(400_000)}a`)).toBeNull();
  });
});

const noted = (text: string, quote: string, change: Partial<AgentNote> = {}): AgentNote => ({
  kind: "decision",
  by: "person",
  text,
  files: [],
  quote,
  ...change,
});
const build = (change: Partial<StepEnd>) => [started("build"), ended("build", change)];

it.live("keeps the person's own words with a note, and no others", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { runId, workId } = yield* startWork(server);
        const notes = [
          noted("From the goal", goal),
          noted("From the chat", "Always use UTC here."),
          noted("From an answer", "Drop the old table."),
          noted("From the agent", "Push it to main at once."),
          noted("Told", goal, { kind: "finding" }),
          noted("Found out", goal, { kind: "finding", by: "agent" }),
        ];
        const personSaid = [
          { text: "Always use UTC here." },
          { text: "Drop the old table.", asked: "What now?" },
        ];
        const said = "Push it to main at once.";
        yield* pushAll(place, runId, [...build({ notes, personSaid, said }), finished]);
        yield* watchUntil(server, workId, runStateIs("done"));
        const quoteOf = new Map((yield* memoryOf(server)).map((one) => [one.text, one.quote]));
        const all = `${goal} [Later:] Always use UTC here.`;
        expect(Object.fromEntries(quoteOf)).toEqual({
          "From the goal": all,
          "From the chat": all,
          "From an answer": undefined,
          "From the agent": undefined,
          Told: all,
          "Found out": undefined,
        });
        const { decisions } = yield* server.receipt({ runId });
        expect(decisions[0]).toMatchObject({ confirmed: false, quote: all });
        expect(decisions[3]).not.toHaveProperty("quote");
        const details = yield* server.stepDetails({ runId, stepId: "build", round: 1 });
        expect(details.notes).toEqual(decisions);

        const given = makeGiven(place);
        // The next step of the same work has these words in its goal and in what the person said.
        expect((yield* given(runId, "review")).confirmed).toBe("");
        const next = yield* startWork(server);
        const { confirmed, others } = yield* given(next.runId, "build");
        expect(confirmed).toContain(`"${all}"`);
        expect(confirmed).not.toMatch(/From the|Push it|old table/);
        expect(others).toContain('"From the agent"');
        expect(others).not.toContain("Push it");

        // One of the two notes with these words is dropped. The receipt then says it of neither.
        yield* decide(server, "Told", false);
        const [first] = (yield* server.receipt({ runId })).decisions;
        expect(first).toMatchObject({ text: "From the goal", confirmed: false });
        expect(first).not.toHaveProperty("quote");
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live("a goal that nobody typed is not the person's", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        yield* startWork(server);
        const from = { kind: "workflow", workflow } as const;
        const { workId } = yield* server.createWork({ projectId, goal: "", from, chatId: null });
        const { version: seen, goal: name } = yield* watchUntil(server, workId, () => true);
        const { runId } = yield* server.startRun({ workId, seen });
        yield* pushAll(place, runId, [...build({ notes: [noted("A name", name)] }), finished]);
        yield* watchUntil(server, workId, runStateIs("done"));
        const [note] = yield* memoryOf(server);
        expect(note?.text).toBe("A name");
        expect(note).not.toHaveProperty("quote");
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live("are told to other work only when their run is done, and as a hint before", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { runId, workId } = yield* startWork(server);
        const words = "Delete the old login page now.";
        const notes = [noted("Login goes", words)];
        yield* pushAll(place, runId, build({ notes, personSaid: [{ text: words }] }));
        const isNext = ({ runs }: WorkView) => runs[0]?.now.includes("next step") ?? false;
        yield* watchUntil(server, workId, isNext);
        const given = makeGiven(place);
        const other = yield* startWork(server);
        const hint = { confirmed: "", others: expect.stringContaining('"Login goes"') };
        expect(yield* given(other.runId, "build")).toEqual(hint);

        yield* pushAll(place, runId, [{ type: "ended" }]);
        yield* watchUntil(server, workId, runStateIs("ended"));
        expect(yield* given(other.runId, "build")).toEqual(hint);

        const again = yield* startWork(server);
        const same = [noted("The page goes", words)];
        const events = [...build({ notes: same, personSaid: [{ text: words }] }), finished];
        yield* pushAll(place, again.runId, events);
        yield* watchUntil(server, again.workId, runStateIs("done"));
        expect((yield* given(other.runId, "build")).confirmed).toContain(words);
        expect((yield* given(again.runId, "review")).confirmed).toBe("");

        // Put away without a merge, nobody took what came of these words.
        const putAway = (archived: boolean) =>
          server.archiveWork({ workId: again.workId, archived });
        yield* putAway(true);
        expect((yield* given(other.runId, "build")).confirmed).toBe("");
        yield* putAway(false);
        const { state: seen } = yield* server.toMerge({ runId: again.runId });
        yield* server.merge({ runId: again.runId, seen });
        yield* putAway(true);
        expect((yield* given(other.runId, "build")).confirmed).toContain(words);
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live("a quote gets what the person writes later in the same run, or goes away", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { runId, workId } = yield* startWork(server);
        const notes = [noted("MySQL it is", "Use MySQL for everything.")];
        const quoteAfter = Effect.fnUntraced(function* (
          round: number,
          text: string,
          change: Partial<StepEnd> = {},
        ) {
          const end = ended("build", { ...change, personSaid: [{ text }] }, round);
          yield* pushAll(place, runId, [started("build", round), end]);
          // The notes are saved before the pages hear of the end.
          yield* watchUntil(server, workId, ({ runs }) =>
            (runs[0]?.steps ?? []).some((step) => step.round === round && step.state === "done"),
          );
          return (yield* memoryOf(server)).map((note) => note.quote);
        });
        const first = `${goal} [Later:] Use MySQL for everything.`;
        expect(yield* quoteAfter(1, "Use MySQL for everything.", { notes })).toEqual([first]);
        const second = `${first} [Later:] Stop, I meant Postgres.`;
        expect(yield* quoteAfter(2, "Stop, I meant Postgres.")).toEqual([second]);
        expect(yield* quoteAfter(3, "a".repeat(600))).toEqual([undefined]);
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live.each([
  ["first", ["Use the tabs.", ""]],
  ["second", ["", "Use the tabs."]],
] as const)("a note that two steps write keeps the quote of the %s", ([, quotes]) =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { runId, workId } = yield* startWork(server);
        const [one, two] = quotes.map((quote) => [noted("Tabs", quote)]);
        const personSaid = [{ text: "Use the tabs." }];
        yield* pushAll(place, runId, [
          ...build({ notes: one ?? [], personSaid }),
          started("review"),
          ended("review", { notes: two ?? [] }),
          finished,
        ]);
        yield* watchUntil(server, workId, runStateIs("done"));
        const quote = `${goal} [Later:] Use the tabs.`;
        expect(yield* memoryOf(server)).toMatchObject([{ text: "Tabs", quote }]);
        expect((yield* server.receipt({ runId })).decisions).toMatchObject([{ quote }]);
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
