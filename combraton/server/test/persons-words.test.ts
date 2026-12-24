// A quote counts only when the person themselves wrote it.
import type { AgentNote, StepEnd } from "@combraton/runner";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { quoteFrom } from "../src/persons-words.ts";
import { ended, started, workflow } from "./examples.ts";
import { finished, makeGiven, memoryOf } from "./path-notes.ts";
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
  const whole = "never say rented, say lent.";

  it("stands there letter by letter, whatever the spaces and the signs around it", () => {
    expect(quoteFrom([text], " never say rented,\n say lent. ")).toBe(whole);
    expect(quoteFrom(["Fine.", text], `“${whole}”`)).toBe(whole);
    expect(quoteFrom([text], "Never say Rented, say lent.")).toBeNull();
    expect(quoteFrom([text], "never say rented. say lent.")).toBeNull();
    expect(quoteFrom([], whole)).toBeNull();
  });

  it("may begin with a capital that the agent put there, and is kept as the person wrote it", () => {
    expect(quoteFrom([text], "Say rented, say lent.")).toBe(whole);
  });

  it("is always whole sentences, so that no word can be cut off", () => {
    expect(quoteFrom(["Hi. Never delete the users! Bye."], "delete the users")).toBe(
      "Never delete the users!",
    );
    expect(quoteFrom(["Never e.g. delete the users."], "delete the users")).toBe(
      "Never e.g. delete the users.",
    );
    expect(quoteFrom(["One rule. Use tabs. No spaces."], "rule. Use tabs. No")).toBe(
      "One rule. Use tabs. No spaces.",
    );
    expect(quoteFrom(["Rules:\n- always round down\n- say lent"], "always round down")).toBe(
      "- always round down",
    );
    expect(quoteFrom(["हमेशा नीचे की ओर गोल करें। धन्यवाद।"], "नीचे की ओर गोल")).toBe(
      "हमेशा नीचे की ओर गोल करें।",
    );
  });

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
