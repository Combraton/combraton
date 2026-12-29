// The person applies a proposal or discards it. Nothing else brings it into a drawing.
import { describe, expect } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { answers, asks, checked, ended, started, workflow } from "./examples.ts";
import { mergeIt, onServer } from "./more-runs.ts";
import { change } from "./plans.ts";
import {
  afterBuild,
  afterEnd,
  changesIn,
  ids,
  newest,
  proposes,
  reads,
  readsAndProposes,
  style,
  talks,
  toPress,
  withRealChanges,
  withStyle,
} from "./proposals.ts";
import { createWork, projectId, pushAll, watchUntil } from "./testkit.ts";

const all = ["build", "review", "tests", "decide"];
const keep = (...steps: readonly string[]) => steps.map((id) => ({ id }));

describe("the person's press on Apply", () => {
  onServer("changes the run once, also from two windows at the same time", (place, server) =>
    Effect.gen(function* () {
      const { workId, runId, chatId } = yield* afterBuild(place, server);
      yield* readsAndProposes(chatId, withStyle);
      const press = yield* toPress(server, workId);
      yield* Effect.all([server.applyProposal(press), server.applyProposal(press)], {
        concurrency: "unbounded",
      });
      yield* server.applyProposal(press);

      const changes = yield* changesIn(place, runId);
      expect(changes).toMatchObject([{ type: "planChanged", proposedBy: "claude", words: "" }]);
      const view = yield* watchUntil(server, workId, ({ proposal }) => proposal === undefined);
      expect(ids(view.runs[0]?.workflow ?? workflow)).toEqual([...all, "lint"]);
      expect(view.workflow && ids(view.workflow)).toEqual([...all, "lint"]);
      const proposal = yield* newest(server, workId);
      expect(proposal.state).toBe("applied");
      expect(proposal.decidedAt).not.toBeNull();
      const { lines } = yield* server.runLog({ runId });
      expect(JSON.stringify(lines)).toContain("as Claude Code proposed");
    }),
  );

  onServer("does nothing when the page showed something else", (place, server) =>
    Effect.gen(function* () {
      const { workId, runId, chatId } = yield* afterBuild(place, server);
      yield* readsAndProposes(chatId, withStyle);
      const { proposalId, seen } = yield* toPress(server, workId);
      const wrong = yield* Effect.flip(server.applyProposal({ proposalId, seen: "another" }));
      expect(wrong.message).toBe("This proposal has changed since you looked at it.");

      // The person changes another step by hand meanwhile. The proposal stays, and says so.
      const steps = workflow.steps.map((step) =>
        step.id === "tests" ? { ...step, name: "All the tests" } : step,
      );
      yield* change(runId, { workflow: { ...workflow, steps } });
      const late = yield* Effect.flip(server.applyProposal({ proposalId, seen }));
      expect(late.message).toBe("This workflow has changed since you looked at it.");
      const now = yield* newest(server, workId);
      expect(now).toMatchObject({ state: "open", hasMoved: true, cannot: null });
      yield* server.applyProposal({ proposalId, seen: now.can?.seen ?? "" });
      const [, second] = yield* changesIn(place, runId);
      expect(second?.workflow.steps).toEqual([...steps, style]);
    }),
  );

  onServer("lets a run go on after its end, and says before what will run", (place, server) =>
    Effect.gen(function* () {
      const { workId, runId, chatId } = yield* afterEnd(place, server);
      const again = {
        steps: withStyle.steps,
        loops: [...workflow.loops, { from: "lint", backTo: "build", max: 2 }],
      };
      yield* readsAndProposes(chatId, again);
      const { can } = yield* newest(server, workId);
      expect(can).toMatchObject({ on: "afterEnd", toRun: ["lint"], canRepeat: all });
      yield* server.applyProposal(yield* toPress(server, workId));
      expect(yield* changesIn(place, runId)).toMatchObject([
        { type: "wentOn", proposedBy: "claude", words: "" },
      ]);
      const view = yield* watchUntil(server, workId, ({ state }) => state === "running");
      expect(view.runs[0]?.endedAt).toBeNull();
    }),
  );

  onServer(
    "is not possible after the merge, and that run gets no other proposal",
    (place, server) =>
      Effect.gen(function* () {
        const { workId, runId, chatId } = yield* afterEnd(place, server);
        yield* readsAndProposes(chatId, withStyle);
        const press = yield* toPress(server, workId);
        yield* mergeIt(server, runId);
        const refused = yield* Effect.flip(server.applyProposal(press));
        expect(refused.message).toContain("is in your folder already");
        expect(yield* newest(server, workId)).toMatchObject({ state: "open", can: null });
        const { message } = yield* Effect.flip(readsAndProposes(chatId, withStyle));
        expect(message).toContain("This run does not go on any more");
        expect(yield* changesIn(place, runId)).toEqual([]);
      }),
  );

  onServer("does only the part that was shown, when a step has begun meanwhile", (place, server) =>
    Effect.gen(function* () {
      const { workId, runId, chatId } = yield* afterBuild(place, server);
      const steps = [
        { id: "build" },
        { id: "review", brief: "Look for slow code too." },
        { id: "tests", command: "npm run test:all" },
        { id: "decide" },
      ];
      yield* readsAndProposes(chatId, { steps });
      const whole = yield* toPress(server, workId);
      yield* pushAll(place, runId, [started("review")]);
      yield* watchUntil(server, workId, ({ runs }) => runs[0]?.steps[1]?.state === "working");

      const refused = yield* Effect.flip(server.applyProposal(whole));
      expect(refused.message).toBe("“Review the change” has begun already, so it stays as it is.");
      expect(refused.nextAction).toBe("This part can still be done: “Login tests” is changed.");
      const { can, cannot } = yield* newest(server, workId);
      expect(can).toMatchObject({
        left: [{ stepId: "review", what: "changed" }],
        commands: [{ stepId: "tests", command: "npm run test:all", before: "npm test" }],
      });
      expect(cannot?.message).toBe(refused.message);
      yield* server.applyProposal(yield* toPress(server, workId));
      const [done] = yield* changesIn(place, runId);
      expect(done?.workflow.steps[1]).toEqual(workflow.steps[1]);
      expect(done?.workflow.steps[2]).toMatchObject({ command: "npm run test:all" });
      // The log of it says what was really done.
      expect((yield* newest(server, workId)).commands).toBe(1);
    }),
  );

  onServer("offers no part that would hang on what cannot be done", (place, server) =>
    Effect.gen(function* () {
      const { workId, runId, chatId } = yield* afterBuild(place, server);
      const second = { ...style, id: "second", name: "Check it twice", after: ["review"] };
      const steps = [
        { id: "build" },
        { id: "review", brief: "Look for slow code too." },
        second,
        ...keep("tests", "decide"),
      ];
      yield* readsAndProposes(chatId, { steps });
      yield* pushAll(place, runId, [started("review")]);
      yield* watchUntil(server, workId, ({ runs }) => runs[0]?.steps[1]?.state === "working");
      const { can, cannot } = yield* newest(server, workId);
      expect(can).toBeNull();
      expect(cannot?.message).toContain("No part of it can be done by itself.");
    }),
  );

  onServer("never takes the check and the question away without the new ones", (place, server) =>
    Effect.gen(function* () {
      const { workId, runId, chatId } = yield* afterBuild(place, server);
      const [, , tests, decide] = workflow.steps;
      const others = [
        { ...tests, id: "all-tests", name: "All the tests" },
        { ...decide, id: "keep", name: "Keep the work", after: ["all-tests"] },
      ];
      const review = { id: "review", brief: "Look for slow code too." };
      yield* readsAndProposes(chatId, { steps: [{ id: "build" }, review, ...others], loops: [] });
      const press = yield* toPress(server, workId);
      yield* pushAll(place, runId, [started("review")]);
      yield* watchUntil(server, workId, ({ runs }) => runs[0]?.steps[1]?.state === "working");
      const { can, cannot } = yield* newest(server, workId);
      expect(can).toBeNull();
      expect(cannot?.message).toContain("No part of it can be done by itself.");
      yield* Effect.flip(server.applyProposal(press));
      expect(yield* changesIn(place, runId)).toEqual([]);
    }),
  );

  onServer("changes a drawing that has not run, and starts nothing", (place, server) =>
    Effect.gen(function* () {
      withRealChanges(place);
      const { workId } = yield* createWork(server);
      const chatId = yield* talks(place, server, workId);
      yield* reads(chatId, {});
      yield* proposes(chatId, withStyle);
      const press = yield* toPress(server, workId);
      yield* Effect.all([server.applyProposal(press), server.applyProposal(press)], {
        concurrency: "unbounded",
      });
      const view = yield* watchUntil(server, workId, ({ proposal }) => proposal === undefined);
      expect(view).toMatchObject({ version: 2, runs: [], state: "draft" });
      expect(view.workflow && ids(view.workflow)).toEqual([...all, "lint"]);
      expect(yield* place.runner.orders).toEqual([]);
    }),
  );

  onServer("keeps an answer only under the question that the person answered", (place, server) =>
    Effect.gen(function* () {
      const blanks = [
        { id: "what", ask: "What is wrong?", example: "It is slow" },
        { id: "where", ask: "Where is it?", example: "In the login" },
      ];
      const [build, ...others] = workflow.steps;
      const asking = { ...build, brief: "Mend {{what}} in {{where}}." } as typeof build;
      const drawing = { ...workflow, blanks, steps: [...(asking ? [asking] : []), ...others] };
      const values = { what: "The clock", where: "The menu" };
      const from = { kind: "workflow", workflow: drawing, values } as const;
      const { workId } = yield* server.createWork({
        projectId,
        goal: "Mend it",
        from,
        chatId: null,
      });
      const chatId = yield* talks(place, server, workId);
      yield* reads(chatId, {});
      const asksOther = [
        blanks[0],
        { id: "where", ask: "Which server may I use?", example: "One" },
      ];
      yield* proposes(chatId, { blanks: asksOther });
      yield* server.applyProposal(yield* toPress(server, workId));
      const view = yield* watchUntil(server, workId, ({ version }) => version > 1);
      expect(view.values).toEqual({ what: "The clock" });
      // Taking it back brings the question back, with what they had said to it.
      yield* server.takeBackProposal(yield* toPress(server, workId));
      const back = yield* watchUntil(server, workId, ({ version }) => version > 2);
      expect(back).toMatchObject({ values, workflow: drawing });
    }),
  );

  onServer("is over once the person discarded it, or a newer one is there", (place, server) =>
    Effect.gen(function* () {
      const { workId, runId, chatId } = yield* afterBuild(place, server);
      yield* readsAndProposes(chatId, withStyle);
      const first = yield* toPress(server, workId);
      yield* readsAndProposes(chatId, { steps: keep("build", "review", "tests") });
      const second = yield* toPress(server, workId);
      expect((yield* Effect.flip(server.applyProposal(first))).message).toBe(
        "A newer proposal took the place of this one.",
      );
      yield* server.dismissProposal({ proposalId: second.proposalId });
      yield* server.dismissProposal({ proposalId: second.proposalId });
      expect((yield* Effect.flip(server.applyProposal(second))).message).toBe(
        "You discarded this proposal.",
      );
      expect((yield* Effect.flip(server.takeBackProposal(second))).message).toBe(
        "You discarded this proposal.",
      );
      expect(yield* newest(server, workId)).toMatchObject({ state: "dismissed", can: null });
      expect(yield* changesIn(place, runId)).toEqual([]);
    }),
  );

  onServer("answers no question that waits, and the run asks as before", (place, server) =>
    Effect.gen(function* () {
      const { workId, runId, chatId } = yield* afterBuild(place, server);
      yield* pushAll(place, runId, [
        started("review"),
        ended("review", { verdict: "approved" }),
        started("tests"),
        checked(0),
        started("decide"),
        asks,
      ]);
      yield* watchUntil(server, workId, ({ state }) => state === "needsYou");
      yield* readsAndProposes(chatId, withStyle);
      yield* server.applyProposal(yield* toPress(server, workId));
      const view = yield* watchUntil(server, workId, ({ proposal }) => proposal === undefined);
      expect(view.state).toBe("needsYou");
      expect(view.runs[0]?.requests).toHaveLength(1);
      expect((yield* place.runner.orders).filter(({ order }) => order === "answer")).toEqual([]);
      yield* pushAll(place, runId, [answers(0)]);
      yield* watchUntil(server, workId, ({ runs }) => runs[0]?.steps[3]?.state === "done");
    }),
  );
});
