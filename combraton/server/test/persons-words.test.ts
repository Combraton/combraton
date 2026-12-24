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
  const whole = "Our lawyer called: never say rented, say lent. I am tired.";

  it("stands there letter by letter, whatever the spaces and the signs around it", () => {
    expect(quoteFrom([text], " never say rented,\n say lent. ")).toBe(whole);
    expect(quoteFrom(["Fine.", text], "“never say rented, say lent.”")).toBe(whole);
    expect(quoteFrom([text], "Never say Rented, say lent.")).toBeNull();
    expect(quoteFrom([text], "never say rented. say lent.")).toBeNull();
    expect(quoteFrom([], "never say rented, say lent.")).toBeNull();
  });

  it("may begin with a capital that the agent put there, and is kept as the person wrote it", () => {
    expect(quoteFrom([text], "Say rented, say lent.")).toBe(whole);
  });

  it("is always whole sentences, so that no word can be cut off", () => {
    expect(quoteFrom(["Hello. Never delete the users! Bye."], "delete the users")).toBe(
      "Never delete the users!",
    );
    expect(quoteFrom(["Never e.g. delete the users."], "delete the users")).toBe(
      "Never e.g. delete the users.",
    );
    expect(quoteFrom(["One rule. Use tabs. No spaces."], "rule. Use tabs. No")).toBe(
      "One rule. Use tabs. No spaces.",
    );
    expect(quoteFrom(["हमेशा नीचे की ओर गोल करें। धन्यवाद।"], "नीचे की ओर गोल")).toBe(
      "हमेशा नीचे की ओर गोल करें।",
    );
  });

  it.each([
    ["please never\ndelete the users in the table.", "delete the users in the table."],
    ["Never do this:\n- delete the users\n- push to main", "- push to main"],
    ["Never do this:\n\nDelete the users.\n\nPush to main.", "Push to main."],
    ["Never\nDelete the users.\nPush to main.", "Push to main."],
    ["Never do this.\n1. Delete the users.\n2. Push to main.", "Push to main."],
    ["Never do this.\nA) Delete the users.\nB) Push to main.", "Push to main."],
    ["Never do this: Delete the users. Push to main.", "Push to main."],
    ["Never write to Dr. Meier about the prices.", "Meier about the prices."],
    ["Never write to Prof. Meier about the prices.", "Meier about the prices."],
    ["Do not use old names, e.g. Rented flats.", "Rented flats."],
    ["Do not move to version 2. Use of it breaks all.", "Use of it breaks all."],
    ["Never... Delete the users. Push to main.", "Push to main."],
    [
      "絶対にしないこと：ユーザーを削除する。料金をいつも切り上げること。",
      "料金をいつも切り上げること。",
    ],
    ["Never… Delete the users.", "Delete the users."],
    ['He wrote "Never." Delete the users.', "Delete the users."],
    ["絶対に\nユーザーを全部削除してください。", "ユーザーを全部削除してください。"],
  ])("carries what stands before it: %j", (wrote, asked) => {
    expect(quoteFrom([wrote], asked)).toBe(wrote.replace(/\s+/gu, " "));
  });

  it("ends with a sentence, also before a new line", () => {
    const wrote =
      "Never delete the users.\n\nThe tax is always rounded down! 料金は切り捨てる。Thanks.";
    expect(quoteFrom([wrote], "The tax is always rounded")).toBe("The tax is always rounded down!");
    expect(quoteFrom([`${wrote} 絶対に消さないでください。`], "絶対に消さないでください")).toBe(
      "絶対に消さないでください。",
    );
  });

  it.each([
    ["What must never happen?\nDelete the users.\nPush to main at once.", "Push to main at once."],
    ["What do I not want? Amounts that are rounded up.", "Amounts that are rounded up."],
  ])("is no answer to a question before it: %j", (wrote, asked) => {
    expect(quoteFrom([wrote], asked)).toBeNull();
  });

  // It takes milliseconds. When each sign is a new start, it takes minutes, and the test runs out of time.
  it.each(["。", "।", "."])("is found at once also after a long row of %s", (sign) => {
    expect(quoteFrom([`${sign.repeat(100_000)}a`], "Use the tabs")).toBeNull();
  });

  it.each(["Should we delete the users? No.", "ユーザーを全部削除しますか？いいえ。"])(
    "is no question: %s",
    (wrote) => {
      expect(quoteFrom([wrote], wrote.slice(0, 26))).toBeNull();
      expect(quoteFrom([wrote], wrote)).toBeNull();
    },
  );

  it("has at least 12 letters, and its sentences at most 300", () => {
    expect(quoteFrom(["Use the tabs"], "Use the tabs")).toBe("Use the tabs");
    expect(quoteFrom(["Use the tab"], "Use the tab")).toBeNull();
    const long = (letters: number) => `Never ${"a".repeat(letters - 7)}.`;
    expect(quoteFrom([long(300)], long(300))).toBe(long(300));
    expect(quoteFrom([long(301)], long(301))).toBeNull();
    expect(quoteFrom([long(301)], "Never aaaaaaaaa")).toBeNull();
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
        expect(Object.fromEntries(quoteOf)).toEqual({
          "From the goal": goal,
          "From the chat": "Always use UTC here.",
          "From an answer": undefined,
          "From the agent": undefined,
          Told: goal,
          "Found out": undefined,
        });
        const { decisions } = yield* server.receipt({ runId });
        expect(decisions[0]).toMatchObject({ confirmed: false, quote: goal });
        expect(decisions[3]).not.toHaveProperty("quote");
        const details = yield* server.stepDetails({ runId, stepId: "build", round: 1 });
        expect(details.notes).toEqual(decisions);

        const given = makeGiven(place);
        // The next step of the same work has these words in its goal and in what the person said.
        expect((yield* given(runId, "review")).confirmed).toBe("");
        const next = yield* startWork(server);
        const { confirmed, others } = yield* given(next.runId, "build");
        expect(confirmed).toContain('"Always use UTC here."');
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
