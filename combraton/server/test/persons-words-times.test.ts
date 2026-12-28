// When the person said something counts as much as what they said: the newest word has to stand last.
import type { Workflow } from "@combraton/drawing";
import type { CallError } from "@combraton/drawing/views";
import type { RunEvent, RunnerError, StepMemory } from "@combraton/runner";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Clock from "effect/Clock";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { change, type Desk, desk, end, run, told } from "./desk.ts";
import { answers, asks, ended, sentBack, started, workflow } from "./examples.ts";
import { build, finished, memoryOf, noted } from "./path-notes.ts";
import { makeTestPlace, pushAll, watchUntil } from "./testkit.ts";

const goal = "Never delete a customer.";
const which: Workflow = {
  ...workflow,
  steps: workflow.steps.map((step) =>
    step.kind === "question"
      ? {
          ...step,
          question: "Which database?",
          answers: [
            { say: "MySQL", then: "continue" },
            { say: "Postgres", then: "continue" },
          ],
        }
      : step,
  ),
};
const chooses = (index: number) => [started("decide"), asks, answers(index)];
const withMySql = `${goal} [Asked: Which database? Chose: MySQL]`;
const quote = goal;
const no = "No, take Postgres.";

/** A clock that goes on by a millisecond each time that it is read, so no two things share a time. */
const ticking = Effect.gen(function* () {
  const real = yield* Clock.Clock;
  let now = Date.UTC(2026, 11, 25);
  const next = () => (now += 1);
  const clock: Clock.Clock = {
    currentTimeMillisUnsafe: next,
    currentTimeMillis: Effect.sync(next),
    currentTimeNanosUnsafe: () => real.currentTimeNanosUnsafe(),
    currentTimeNanos: real.currentTimeNanos,
    monotonicTimeNanosUnsafe: () => real.monotonicTimeNanosUnsafe(),
    monotonicTimeNanos: real.monotonicTimeNanos,
    sleep: (duration) => real.sleep(duration),
  };
  return clock;
});
const timeNow = Effect.map(DateTime.now, DateTime.formatIso);

const withDesk = (
  test: (at: Desk) => Effect.Effect<void, CallError | RunnerError, StepMemory>,
  first = goal,
) =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const from = { kind: "workflow", workflow: which } as const;
    yield* place.whileOpen((server) =>
      Effect.orDie(Effect.flatMap(desk(place, server, first, from), test)),
    );
  }).pipe(
    Effect.provideServiceEffect(Clock.Clock, ticking),
    Effect.scoped,
    Effect.provide(NodeServices.layer),
  );

const writes = Effect.fnUntraced(function* (at: Desk, chatId: string, text: string) {
  at.place.agents.personSaid.set(chatId, [{ at: yield* timeNow, text }]);
});
/** A run in chats of its own that ends with these events. */
const later = Effect.fnUntraced(function* (at: Desk, more: readonly RunEvent[], state = "done") {
  const runId = yield* run(at);
  const [, wrote] = build({ notes: [noted("Two", goal)] });
  const begun = { ...started("build"), chatId: "chat-2" };
  yield* pushAll(at.place, runId, [begun, ...(wrote ? [wrote] : []), ...more]);
  yield* watchUntil(at.server, at.workId, ({ runs }) =>
    runs.some((one) => one.runId === runId && one.state === state),
  );
});
/** Two agents work at the same time, and the one that began later ends first. */
const sideBySide = Effect.fnUntraced(function* (at: Desk, first: string, second: string) {
  yield* writes(at, first, "Take MySQL.");
  yield* writes(at, second, no);
  const ends = (stepId: string, text: string) =>
    ended(stepId, { verdict: "approved", personSaid: [{ text }] }, stepId === "build" ? 2 : 1);
  const more = [
    started("build", 2),
    started("review"),
    ends("review", first === "chat-review" ? "Take MySQL." : no),
    ends("build", first === "chat-review" ? no : "Take MySQL."),
  ];
  yield* end(at, yield* run(at), { quote, more });
});

type Way = (at: Desk) => Effect.Effect<unknown, CallError | RunnerError>;
const lost: RunEvent = {
  type: "continued",
  stepId: "review",
  redo: true,
  note: "No, delete them.",
};
it.live.each<[string, Way, readonly string[]]>([
  [
    "all in its order from two agents side by side",
    (at) => sideBySide(at, "chat-review", "chat-build"),
    [`${goal} [Later:] Take MySQL. [Later:] ${no}`],
  ],
  [
    "nothing when the one that was told last ended first",
    (at) => sideBySide(at, "chat-build", "chat-review"),
    [],
  ],
  [
    "nothing when a later run repeats an answer that was taken back",
    (at) =>
      Effect.gen(function* () {
        const again = [sentBack("decide", 2, no), started("build", 2), ended("build", {}, 2)];
        yield* end(at, yield* run(at), { quote, more: [...chooses(0), ...again] });
        yield* later(at, [...chooses(0), finished]);
      }),
    [],
  ],
  [
    "nothing when it was taken back after the end of the first run",
    (at) =>
      Effect.gen(function* () {
        yield* end(at, yield* run(at), { quote, more: chooses(0) });
        yield* writes(at, "chat-build", no);
        yield* later(at, [...chooses(0), finished]);
      }),
    [],
  ],
  [
    "nothing when a note to go on was never sent to a step",
    (at) =>
      Effect.gen(function* () {
        yield* end(at, yield* run(at), { quote });
        const judged = [started("review"), ended("review", { verdict: "sendBack" })];
        const paused = { type: "paused", stepId: "review", why: "loopLimit", text: "" } as const;
        yield* later(at, [...judged, paused, lost, { type: "ended" }], "ended");
      }),
    [],
  ],
])("other work is told %s", ([, way, words]) =>
  withDesk(
    Effect.fnUntraced(function* (at) {
      yield* way(at);
      expect(yield* told(at)).toEqual(words);
    }),
  ),
);

it.live("of two runs with the same answer, the later one has the words", () =>
  withDesk(
    Effect.fnUntraced(function* (at) {
      yield* end(at, yield* run(at), { quote, more: chooses(0) });
      yield* later(at, [...chooses(0), finished]);
      const quotes = (yield* memoryOf(at.server)).map((note) => [note.text, note.quote]);
      expect(Object.fromEntries(quotes)).toEqual({ One: undefined, Two: withMySql });
      expect(yield* told(at)).toEqual([withMySql]);
    }),
  ),
);

it.live("a quote has the time of its last word, and the latest one stands first", () =>
  withDesk(
    Effect.fnUntraced(function* (at) {
      const runId = yield* run(at);
      yield* pushAll(at.place, runId, build({ notes: [noted("One", goal)] }));
      yield* watchUntil(at.server, at.workId, ({ runs }) => runs[0]?.steps[0]?.state === "done");
      const mysql = "Use MySQL for the shop.";
      const other = yield* desk(at.place, at.server, mysql);
      yield* end(other, yield* run(other), { quote: mysql, text: "Two" });
      const between = yield* timeNow;
      yield* pushAll(at.place, runId, [...chooses(1), finished]);
      yield* watchUntil(at.server, at.workId, ({ runs }) => runs[0]?.state === "done");
      const all = yield* memoryOf(at.server);
      const [one = "", two = ""] = ["One", "Two"].map(
        (text) => all.find((note) => note.text === text)?.savedAt,
      );
      expect([one > between, two < between]).toEqual([true, true]);
      expect(yield* told(at)).toEqual([withMySql.replace("MySQL", "Postgres"), mysql]);
    }),
  ),
);

const arrows = (drawing: Workflow): Workflow => ({
  ...drawing,
  steps: drawing.steps.map((step) => {
    const after = { tests: ["build"], review: ["tests"], decide: ["review"] }[step.id];
    return after ? { ...step, after } : step;
  }),
});
const claudeBuilds = (drawing: Workflow): Workflow => ({
  ...drawing,
  steps: drawing.steps.map((step) =>
    step.id === "build" && "agent" in step ? { ...step, agent: "claude" } : step,
  ),
});
it.live("a change of only the effort takes nothing back", () =>
  withDesk(
    Effect.fnUntraced(function* (at) {
      yield* change(at, (drawing) => ({
        ...drawing,
        steps: drawing.steps.map((step) =>
          step.id === "build" && "agent" in step ? { ...step, effort: "high" } : step,
        ),
      }));
      yield* end(at, yield* run(at), { quote });
      expect(yield* told(at)).toEqual([quote]);
    }),
  ),
);

it.live.each<[string, string, (drawing: Workflow) => Workflow]>([
  ["the order of the steps", "Always review before the tests run.", arrows],
  ["an agent, after words that name its maker", "Never the one from OpenAI.", claudeBuilds],
  ["an agent, after words about a model", "Use the cheap model for all.", claudeBuilds],
  ["an agent, after words about an effort", "Use a low effort for all.", claudeBuilds],
  ["an agent, after words that name one", "CODEX writes all code, never the other.", claudeBuilds],
])("a change by hand can take back what was written: %s", ([, first, how]) =>
  withDesk(
    Effect.fnUntraced(function* (at) {
      yield* change(at, how);
      yield* end(at, yield* run(at), { quote: first });
      expect(yield* told(at)).toEqual([]);
    }),
    first,
  ),
);
