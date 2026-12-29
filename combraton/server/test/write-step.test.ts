// An agent writes what is missing in one step, because the person pressed one button there.
import type { Step, Workflow } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import type { Handlers } from "../src/index.ts";
import { ByAgent } from "../src/records.ts";
import { rowOf, says } from "./drawing-agents.ts";
import { workflow } from "./examples.ts";
import { createWork, goal, makeTestPlace, projectId, startWork, watchUntil } from "./testkit.ts";

const change = (from: Workflow, stepId: string, words: Partial<Step>): Workflow => ({
  ...from,
  steps: from.steps.map((step) => (step.id === stepId ? ({ ...step, ...words } as Step) : step)),
});
/** Nobody has said yet what the first step should do. */
const empty = change(workflow, "build", { brief: "" });
const [before] = empty.steps;
const brief = "Find the reason and mend it.";
const written = change(workflow, "build", { brief });
const [after] = written.steps;

const readByAgent = Schema.decodeUnknownSync(ByAgent);
const isThrough = ({ drawnBy }: WorkView) => drawnBy !== null && !drawnBy.isDrawing;
const isAtWork = ({ drawnBy }: WorkView) => drawnBy?.chatId === "chat-1";
const mend = (server: Handlers, workId: string, stepId = "build") =>
  server.askForChange({ workId, words: "", mends: { stepId } });

/** A server with one such drawing, and an agent that answers only when the test says so. */
const withWriter = <A, E>(
  answer: Workflow,
  work: (of: {
    readonly server: Handlers;
    readonly workId: string;
    readonly save: (basedOn: number, next: Workflow) => ReturnType<Handlers["changeWorkflow"]>;
    readonly now: () => ReturnType<typeof watchUntil>;
    /** Lets the agent answer, and gives what the person sees then. */
    readonly answered: () => ReturnType<typeof watchUntil>;
    readonly asked: readonly { readonly brief?: string | undefined }[];
  }) => Effect.Effect<A, E>,
  drawing = empty,
) =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const mayAnswer = yield* Deferred.make<void>();
    place.agents.answer = () => Effect.as(Deferred.await(mayAnswer), says(JSON.stringify(answer)));
    return yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const from = { kind: "workflow", workflow: drawing } as const;
        const { workId } = yield* server.createWork({ projectId, goal, from, chatId: null });
        return yield* work({
          server,
          workId,
          save: (basedOn, next) =>
            server.changeWorkflow({ workId, basedOn, workflow: next, values: {} }),
          now: () => watchUntil(server, workId, () => true),
          answered: () =>
            Effect.andThen(
              Deferred.succeed(mayAnswer, undefined),
              watchUntil(server, workId, isThrough),
            ),
          asked: place.agents.asked,
        });
      }),
    );
  }).pipe(Effect.scoped);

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
          "Claude Code wrote what “Mend the login” is told, and so did you. Say in the step which one stays.",
        );
        // The person has decided.
        yield* server.stopDrawing({ workId });
        const decided = yield* now();
        expect(decided.workflow).toEqual(mine);
        expect(decided.drawnBy).not.toHaveProperty("mends");
      }),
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
