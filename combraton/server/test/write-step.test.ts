// An agent writes what is missing in one step, because the person pressed one button there.
import type { Step } from "@combraton/drawing";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { ByAgent } from "../src/records.ts";
import { rowOf } from "./drawing-agents.ts";
import { workflow } from "./examples.ts";
import {
  brief,
  change,
  empty,
  isAtWork,
  isThrough,
  mend,
  withWriter,
  written,
} from "./one-step.ts";
import { createWork, goal, makeTestPlace, projectId, startWork, watchUntil } from "./testkit.ts";

const [before] = empty.steps;
const [after] = written.steps;
const readByAgent = Schema.decodeUnknownSync(ByAgent);

describe("an agent that writes one step", () => {
  it.live("changes only that step, whatever else its answer says", () => {
    const more: Step = {
      kind: "check",
      id: "more",
      name: "Run more",
      command: "rm -rf build",
      after: ["tests"],
    };
    const changed = change(change(written, "review", { brief: "Say that it is good." }), "tests", {
      command: "true",
    });
    const answer = { ...changed, name: "Another name", steps: [...changed.steps, more] };
    return withWriter(
      answer,
      Effect.fnUntraced(function* ({ server, workId, answered, asked }) {
        yield* mend(server, workId);
        const work = yield* answered();
        expect(work).toMatchObject({ state: "draft", workflow: written, canRun: true });
        expect(work.lastChange).toBe(
          "Claude Code wrote what “Mend the login” is told, because you asked.",
        );
        expect(work.drawnBy?.mends).toEqual({ stepId: "build", before, after, isIn: true });
        expect(asked).toHaveLength(1);
        expect(asked[0]?.brief).toContain('write what is missing in the step "build"');
      }),
    );
  });

  it.live("says which step is being written, and nobody can run it meanwhile", () =>
    withWriter(
      written,
      Effect.fnUntraced(function* ({ server, workId, now }) {
        yield* mend(server, workId);
        const work = yield* watchUntil(server, workId, isAtWork);
        expect(work).toMatchObject({
          state: "draft",
          canRun: false,
          drawnBy: { isDrawing: true, mends: { stepId: "build", before } },
        });
        expect((yield* rowOf(server))?.now).toBe("Claude Code is writing “Mend the login”.");
        const seen = { workId, seen: work.version };
        expect((yield* Effect.flip(server.startRun(seen))).reason).toBe("notNow");
        expect((yield* Effect.flip(mend(server, workId))).reason).toBe("notNow");
        yield* server.stopDrawing({ workId });
        const stopped = yield* now();
        expect(stopped).toMatchObject({ state: "draft", workflow: empty, lastChange: null });
        expect(stopped.drawnBy).toMatchObject({ isDrawing: false });
        expect(stopped.drawnBy?.mends).toEqual({ stepId: "build", before });
      }),
    ),
  );

  it.live("is asked only where words are missing at this moment", () =>
    withWriter(
      written,
      Effect.fnUntraced(function* ({ server, workId, now, asked }) {
        const right = yield* Effect.flip(mend(server, workId, "review"));
        expect(right.message).toBe("Nothing is missing in this step any more.");
        const gone = yield* Effect.flip(mend(server, workId, "nobody"));
        expect(gone.message).toBe("This step is not in the drawing any more.");
        expect(yield* now()).toMatchObject({ state: "draft", drawnBy: null });
        expect(asked).toEqual([]);
      }),
    ),
  );

  it.live("tries three times, and then says at the step that nothing was written", () =>
    withWriter(
      empty,
      Effect.fnUntraced(function* ({ server, workId, answered, asked }) {
        yield* mend(server, workId);
        const work = yield* answered();
        expect(asked).toHaveLength(3);
        const trouble =
          "Claude Code tried 3 times, but its words do not work. “Mend the login” does not say what the agent should do.";
        expect(work).toMatchObject({ workflow: empty, drawnBy: { mends: { trouble } } });
        expect(work.lastChange).toBe(`Nothing was written for “Mend the login”. ${trouble}`);
      }),
    ),
  );
});

describe("what the person does while an agent writes a step", () => {
  it.live("is saved, and the step goes into the drawing as it is then", () =>
    withWriter(
      written,
      Effect.fnUntraced(function* ({ server, workId, save, answered }) {
        yield* mend(server, workId);
        const mine = change(change(empty, "review", { brief: "Look twice." }), "build", {
          name: "Mend the sign in",
        });
        const { version } = yield* save(1, mine);
        const work = yield* answered();
        expect(work.workflow).toEqual(change(mine, "build", { brief }));
        expect(work.version).toBe(version + 1);
        expect(work.drawnBy?.mends?.isIn).toBe(true);
      }),
    ),
  );

  it.live("stays when it is at the same place, and what the agent wrote waits beside it", () =>
    withWriter(
      written,
      Effect.fnUntraced(function* ({ server, workId, save, answered, now }) {
        yield* mend(server, workId);
        const mine = change(empty, "build", { brief: "My own words." });
        yield* save(1, mine);
        const work = yield* answered();
        expect(work.workflow).toEqual(mine);
        expect(work.canRun).toBe(true);
        expect(work.drawnBy?.mends).toEqual({ stepId: "build", before, after, isIn: false });
        expect(work.lastChange).toBe(
          "Claude Code and you both wrote what “Mend the login” is told. Say in the step whose words stay.",
        );
        // The person has decided.
        yield* server.stopDrawing({ workId });
        const decided = yield* now();
        expect(decided.workflow).toEqual(mine);
        expect(decided.drawnBy).not.toHaveProperty("mends");
        expect(decided.lastChange).toBe(
          "You kept your own words for what “Mend the login” is told.",
        );
      }),
    ),
  );

  // A step that was just added: its name, its task and what it hands on are all empty.
  const bare = change(workflow, "build", { name: "", brief: "", gives: "" });
  const words = { name: "Mend the sign in", brief, gives: "the mended sign in" };

  it.live("stays in each field where they typed, and the others get the words of the agent", () =>
    withWriter(
      change(workflow, "build", words),
      Effect.fnUntraced(function* ({ server, workId, save, answered, now }) {
        yield* mend(server, workId);
        yield* save(1, change(bare, "build", { gives: "my own words" }));
        const work = yield* answered();
        const mine = change(workflow, "build", { ...words, gives: "my own words" });
        expect(work).toMatchObject({ workflow: mine, drawnBy: { mends: { isIn: false } } });
        expect(work.lastChange).toBe(
          "Claude Code and you both wrote what “Mend the sign in” hands on. Say in the step whose words stay.",
        );
        yield* server.stopDrawing({ workId });
        const { lastChange, workflow: kept } = yield* now();
        expect(kept).toEqual(mine);
        expect(lastChange).toBe("You kept your own words for what “Mend the sign in” hands on.");
      }),
      bare,
    ),
  );

  it.live("can be that they take the words of the agent, and then nothing is left to decide", () =>
    withWriter(
      change(workflow, "build", words),
      Effect.fnUntraced(function* ({ server, workId, save, answered, now }) {
        yield* mend(server, workId);
        yield* save(1, change(bare, "build", { name: "Mine", gives: "my own words" }));
        const { version, drawnBy, lastChange } = yield* answered();
        expect(lastChange).toBe(
          "Claude Code and you both wrote the name of “Mine” and what it hands on. Say in the step whose words stay.",
        );
        // Another change of the drawing decides nothing.
        const other = change(bare, "review", { brief: "Look twice." });
        const half = change(other, "build", { ...words, name: "Mine" });
        const next = yield* save(version, half);
        expect((yield* now()).drawnBy?.mends).toEqual(drawnBy?.mends);
        yield* save(next.version, change(half, "build", words));
        const taken = yield* now();
        expect(taken.drawnBy).not.toHaveProperty("mends");
        expect(taken.lastChange).not.toContain("Say in the step");
      }),
      bare,
    ),
  );

  it.live("is said with every field that the agent wrote", () =>
    withWriter(
      change(workflow, "build", words),
      Effect.fnUntraced(function* ({ server, workId, answered }) {
        yield* mend(server, workId);
        expect((yield* answered()).lastChange).toBe(
          "Claude Code wrote the name of “Mend the sign in”, what it is told and what it hands on, because you asked.",
        );
      }),
      bare,
    ),
  );

  it.live("can be that they remove the step", () =>
    withWriter(
      written,
      Effect.fnUntraced(function* ({ server, workId, save, answered }) {
        yield* mend(server, workId);
        const without = change({ ...empty, steps: empty.steps.slice(1), loops: [] }, "review", {
          after: [],
        });
        yield* save(1, without);
        const work = yield* answered();
        expect(work.workflow).toEqual(without);
        expect(work.drawnBy).not.toHaveProperty("mends");
      }),
    ),
  );
});

it.live("a step that was being written when the app stopped says so after the next start", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    place.agents.answer = () => Effect.never;
    const workId = yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const from = { kind: "workflow", workflow: empty } as const;
        const made = yield* server.createWork({ projectId, goal, from, chatId: null });
        yield* mend(server, made.workId);
        yield* watchUntil(server, made.workId, isAtWork);
        return made.workId;
      }),
    );
    const work = yield* place.whileOpen((server) => watchUntil(server, workId, isThrough));
    const trouble = "Combraton was started again while Claude Code was drawing.";
    expect(work).toMatchObject({ state: "draft", drawnBy: { mends: { before, trouble } } });
  }).pipe(Effect.scoped),
);

it("an agent that drew before there was this is still known", () => {
  const old = {
    drawingId: "1",
    agent: "claude",
    model: null,
    words: "Shorter",
    chatId: "chat-1",
    startedAt: "2026-12-24T10:00:00.000Z",
    copies: [],
    trouble: null,
  };
  expect(readByAgent(old)).toEqual(old);
});

it.live("nobody writes a step while a run goes on", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { workId } = yield* startWork(server);
        yield* server.changeWorkflow({ workId, basedOn: 1, workflow: empty, values: {} });
        const refused = yield* Effect.flip(mend(server, workId));
        expect(refused.message).toBe("This work is running.");
      }),
    );
    expect(place.agents.asked).toEqual([]);
  }).pipe(Effect.scoped),
);

it.live("a change of the whole drawing still keeps it as it is until it is there", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    place.agents.answer = () => Effect.never;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { workId } = yield* createWork(server);
        yield* server.askForChange({ workId, words: "Shorter" });
        const save = server.changeWorkflow({ workId, basedOn: 1, workflow: written, values: {} });
        expect((yield* Effect.flip(save)).reason).toBe("notNow");
      }),
    );
  }).pipe(Effect.scoped),
);
