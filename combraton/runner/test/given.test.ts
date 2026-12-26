// What the person changed of what a step is given: that step is told it in every round, and no other.
import type { GivenChange } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";
import { describe, expect, it } from "vite-plus/test";

import { writeBrief } from "../src/brief.ts";
import { givenParts } from "../src/given.ts";
import { readHistory } from "../src/history.ts";
import { DrawingRuns, nothingToTell, type RunEvent, type RunInput } from "../src/index.ts";
import { agent, check, did, numbered, review, runOf, unhappy } from "./drawings.ts";
import { live, makeRun, provided } from "./run-kit.ts";

const steps = [
  agent("plan"),
  check("lint", ["plan"], "npm run lint"),
  agent("build", ["lint"]),
  review("look", ["build"]),
];
const reused = [
  { stepId: "plan", result: "One key per parcel.", said: "Wait 5 minutes.", chatId: "chat-1" },
  { stepId: "lint", result: 'The command "npm run lint" passed.', said: "0 faults", chatId: null },
];
const plain = runOf(steps, [], { reused });
const changed = (changes: readonly GivenChange[], more: Partial<RunInput> = {}): RunInput => ({
  ...plain,
  given: { stepId: "build", changes },
  ...more,
});

const briefOf = (input: RunInput, stepId = "build", events: readonly RunEvent[] = []) => {
  const step = input.workflow.steps.find(({ id }) => id === stepId);
  if (step?.kind !== "agent" && step?.kind !== "review") throw new Error(stepId);
  const history = readHistory(input, numbered(events));
  const memory = nothingToTell;
  return writeBrief({ input, step, history, memory, mark: "k3x9", personsFiles: [] });
};
const partsOf = (input: RunInput, stepId = "build") => {
  const step = input.workflow.steps.find(({ id }) => id === stepId);
  if (step === undefined) throw new Error(stepId);
  return givenParts(input, step, readHistory(input, []));
};

const back = {
  type: "sentBack",
  from: "look",
  to: "build",
  round: 2,
  note: "Twice!",
} as const;
const text = "  Use an outbox.\nNo new table.  ";

describe("a brief with changes of the person", () => {
  it("has the changed goal, step and result, letter by letter, in place of the old ones", () => {
    const brief = briefOf(
      changed([
        { part: "goal", text: "Retry once." },
        { part: "brief", text },
        { part: "handOff", stepId: "plan", text: "Two keys." },
      ]),
    );
    expect(brief).toContain("# The goal of the whole work\nRetry once.\n\n");
    expect(brief).toContain(`# Your step: build\n${text}\n\n`);
    expect(brief).toContain(
      "## plan\nThe person changed what this step handed on:\n<k3x9>\nTwo keys.\n</k3x9>",
    );
    for (const old of ["Tidy the list", "do build", "One key per parcel", "Wait 5 minutes"]) {
      expect(brief).not.toContain(old);
    }
    expect(brief).toContain("0 faults");
  });

  it("says nothing of what was left out", () => {
    const brief = briefOf(
      changed([
        { part: "goal", text: null },
        { part: "brief", text: null },
        { part: "handOff", stepId: "plan", text: null },
        { part: "handOff", stepId: "lint", text: null },
      ]),
    );
    expect(brief).toContain("# Your step: build\n\n");
    for (const old of ["goal", "Tidy the list", "do build", "What the steps before you did"]) {
      expect(brief.split("# Notes for later agents")[0]).not.toContain(old);
    }
    // The part about notes speaks of the goal, which is not there.
    expect(brief).not.toContain("The goal above");
  });

  it("puts a change after the older words of the person, and before their note", () => {
    const words = {
      saidBefore: [{ text: "Use a table.", to: ["build"] }],
      note: { stepIds: ["build"], text: "Be quick." },
    };
    const brief = briefOf(changed([{ part: "brief", text }], words));
    expect(brief).toContain(
      "The person said to your step: Use a table.\n\nThen the person changed what you are given above: your step. Where that goes against the words before this line, it counts.\n\nThe person said to your step: Be quick.",
    );
    expect(briefOf(changed([{ part: "brief", text: null }], words))).not.toContain("Then the");
    expect(briefOf(changed([{ part: "brief", text }]))).not.toContain("Then the person");
  });

  it("is the same as ever for every other step, and without changes", () => {
    const input = changed([
      { part: "goal", text: null },
      { part: "brief", text },
    ]);
    const events = did("build");
    expect(briefOf(input, "look", events)).toBe(briefOf(plain, "look", events));
    expect(briefOf(changed([]))).toBe(briefOf(plain));
  });
});

describe("the parts of what a step is given", () => {
  it("are the words of its brief, with who handed them on", () => {
    const parts = partsOf({ ...plain, note: { stepIds: ["build"], text: "Be quick." } });
    expect(parts).toEqual([
      { part: "brief", text: "do build" },
      { part: "goal", text: "Tidy the list" },
      { part: "note", text: "Be quick." },
      { part: "handOff", from: "plan", text: "One key per parcel.\nWait 5 minutes." },
      { part: "handOff", from: "lint", text: 'The command "npm run lint" passed.\n0 faults' },
    ]);
  });

  it("hold why the work was sent back, and forget it when that round is done", () => {
    const step = agent("build", ["lint"]);
    const events = [...did("build"), back];
    const parts = (told: readonly RunEvent[]) =>
      givenParts(plain, step, readHistory(plain, numbered(told)));
    expect(parts(events)).toContainEqual({ part: "sentBack", from: "look", text: "Twice!" });
    expect(parts([...events, ...did("build", 2)]).map(({ part }) => part)).not.toContain(
      "sentBack",
    );
  });

  it("say what the person changed, and still know what was left out", () => {
    const input = changed([
      { part: "brief", text },
      { part: "goal", text: null },
      { part: "handOff", stepId: "plan", text: null },
    ]);
    expect(partsOf(input).slice(0, 3)).toEqual([
      { part: "brief", text, change: "rewritten" },
      { part: "goal", text: "Tidy the list", change: "leftOut" },
      {
        part: "handOff",
        from: "plan",
        text: "One key per parcel.\nWait 5 minutes.",
        change: "leftOut",
      },
    ]);
    expect(partsOf(input, "look").every((one) => one.change === undefined)).toBe(true);
  });
});

live("a step is told the change in each of its rounds, and the review never", () =>
  provided(
    Effect.gen(function* () {
      let reviews = 0;
      const loops = [{ from: "look", backTo: "build", max: 1 }];
      const run = yield* makeRun(
        [agent("build"), review("look", ["build"])],
        {
          look: () =>
            Effect.succeed(
              reviews++ === 0
                ? { ...unhappy, result: "Not yet" }
                : { verdict: "approved", result: "Good" },
            ),
        },
        loops,
      );
      const given = { stepId: "build", changes: [{ part: "brief", text }] } as const;
      yield* Effect.gen(function* () {
        yield* (yield* DrawingRuns).start({ ...run.input, given });
        yield* run.until("finished");
      }).pipe(Effect.provide(run.layer));
      const briefs = (title: string) =>
        run.told.filter((one) => one.title === title).map(({ brief }) => brief);
      expect(briefs("build")).toHaveLength(2);
      for (const brief of briefs("build")) {
        expect(brief).toContain(text);
        expect(brief).not.toContain("do build");
      }
      for (const brief of briefs("look")) expect(brief).not.toContain("outbox");
    }),
  ),
);
