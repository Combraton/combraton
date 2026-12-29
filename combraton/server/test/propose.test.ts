// The agent in the chat about a workflow proposes a change. It is checked and saved, and does nothing.
import { describe, expect } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import { WorkflowProposing, WorkflowReading } from "../src/index.ts";
import { workflow } from "./examples.ts";
import { onServer } from "./more-runs.ts";
import { change, withLint } from "./plans.ts";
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
  withRealChanges,
  withStyle,
} from "./proposals.ts";
import { key, said } from "./talk-about-work.ts";
import { createWork, watchUntil } from "./testkit.ts";

const keep = (...steps: readonly string[]) => steps.map((id) => ({ id }));

describe("a proposal of the agent in the chat about a workflow", () => {
  onServer(
    "is saved with all that the person reads, and changes and starts nothing",
    (place, server) =>
      Effect.gen(function* () {
        const { workId, runId, chatId } = yield* afterBuild(place, server);
        place.agents.talk.entries.set(chatId, [
          said(`Rules of ours\n\n# What the person writes\n\nLint it too. ${key}`, "person"),
          said("I propose it."),
        ]);
        const orders = (yield* place.runner.orders).length;
        const answer = yield* readsAndProposes(chatId, withStyle);
        expect(answer).toContain("Nothing is changed and nothing has started.");

        const proposal = yield* newest(server, workId);
        expect(proposal).toMatchObject({ runId, agent: "claude", state: "open", decidedAt: null });
        expect(proposal.why).toBe("The person wants it so.");
        expect(proposal.asked).toContain("Lint it too.");
        expect(proposal.asked).not.toContain("Rules of ours");
        expect(proposal.asked).not.toContain(key);
        expect(proposal.can).toMatchObject({
          on: "run",
          commands: [
            { stepId: "lint", name: "Check the style", command: "npm run lint", before: null },
          ],
          toRun: ["review", "tests", "decide", "lint"],
          left: [],
        });
        expect(ids(proposal.after)).toEqual(["build", "review", "tests", "decide", "lint"]);

        const view = yield* watchUntil(server, workId, (work) => work.proposal !== undefined);
        expect(view.proposal).toMatchObject({
          proposalId: proposal.proposalId,
          runId,
          commands: 1,
        });
        expect(view.runs[0]?.workflow).toEqual(workflow);
        expect(yield* changesIn(place, runId)).toEqual([]);
        expect(yield* place.runner.orders).toHaveLength(orders);
      }),
  );

  onServer("needs a look at the whole drawing of now before", (place, server) =>
    Effect.gen(function* () {
      const { workId, runId, chatId } = yield* afterBuild(place, server);
      const first = yield* Effect.flip(proposes(chatId, withStyle));
      expect(first.message).toBe("You have not read the drawing of now.");
      // The work's own drawing is only for the next run.
      yield* reads(chatId, {});
      expect((yield* Effect.flip(proposes(chatId, withStyle))).nextAction).toContain('"path"');
      yield* reads(chatId);
      yield* change(runId, { workflow: withLint });
      const late = yield* Effect.flip(proposes(chatId, withStyle));
      expect(late.message).toBe("This workflow has changed since you looked at it.");
      expect((yield* server.listProposals({ workId })).proposals).toEqual([]);
    }),
  );

  onServer("needs all parts of a long drawing", (place, server) =>
    Effect.gen(function* () {
      const { runId, chatId } = yield* afterBuild(place, server);
      const { drawing } = yield* WorkflowReading;
      const long = "Look at this file too, and say what is wrong in it.\n".repeat(400);
      const steps = workflow.steps.map((step) =>
        step.kind === "review" ? { ...step, brief: long } : step,
      );
      yield* change(runId, { workflow: { ...workflow, steps } });
      const first = yield* drawing(chatId, { path: "first" });
      const count = Number(/^This is part 1 of (\d+)\./u.exec(first)?.[1]);
      expect(count).toBeGreaterThan(2);
      for (let part = 2; part <= count; part += 1) {
        const early = yield* Effect.flip(proposes(chatId, withStyle));
        expect(early.message).toBe("You have not read the drawing of now.");
        yield* drawing(chatId, { path: "first", part });
      }
      expect(yield* proposes(chatId, withStyle)).toContain("Your proposal is saved.");
    }),
  );

  onServer("never has the number of a change that the agent did not read", (place, server) =>
    Effect.gen(function* () {
      const { runId, chatId } = yield* afterBuild(place, server);
      const { events } = place.runs;
      const event = { type: "planChanged", workflow: withLint, words: "", proposedBy: "person" };
      // The log has the change already, and the saved run does not.
      const ahead = { number: 3, at: "2026-12-29T10:00:00.000Z", event };
      Object.assign(place.runs, {
        events: (id: string) => Stream.concat(events(id), Stream.make(ahead)),
      });
      expect(yield* reads(chatId)).not.toContain("npm run lint");
      Object.assign(place.runs, { events });
      yield* change(runId, { workflow: withLint });
      const late = yield* Effect.flip(proposes(chatId, withStyle));
      expect(late.message).toBe("This workflow has changed since you looked at it.");
    }),
  );

  onServer("takes the place of the open one, which stays readable", (place, server) =>
    Effect.gen(function* () {
      const { workId, chatId } = yield* afterBuild(place, server);
      yield* readsAndProposes(chatId, withStyle);
      yield* readsAndProposes(chatId, { steps: keep("build", "review", "tests") });
      const { proposals } = yield* server.listProposals({ workId });
      expect(proposals.map(({ state }) => state)).toEqual(["open", "replaced"]);
      const old = yield* server.showProposal({ proposalId: proposals[1]?.proposalId ?? "" });
      expect(old).toMatchObject({ can: null, cannot: null, state: "replaced" });
      expect(ids(old.after)).toContain("lint");
    }),
  );

  onServer(
    "is refused with the step that has begun, and what can be done instead",
    (place, server) =>
      Effect.gen(function* () {
        const { chatId } = yield* afterBuild(place, server);
        const steps = [
          { id: "build", brief: "Mend it better." },
          ...keep("review", "tests", "decide"),
        ];
        const { message, nextAction } = yield* Effect.flip(readsAndProposes(chatId, { steps }));
        expect(message).toBe("“Mend the login” has begun already, so it stays as it is.");
        expect(nextAction).toContain("a new step after it");
        expect(nextAction).toContain("the person presses Redo there");
      }),
  );

  onServer(
    "is held to the rules of every drawing, and to the agents that are ready",
    (place, server) =>
      Effect.gen(function* () {
        const { chatId } = yield* afterBuild(place, server);
        const refused = (steps: readonly object[], more = {}) =>
          Effect.map(
            Effect.flip(readsAndProposes(chatId, { steps, ...more })),
            ({ message }) => message,
          );
        const three = keep("build", "review", "tests");
        const other = { id: "review", agent: "gemini" };
        expect(yield* refused([...keep("build"), other, ...keep("tests", "decide")])).toContain(
          "Gemini is not ready",
        );
        expect(yield* refused([...three, { ...style, after: ["nowhere"] }])).not.toBe("");
        expect(yield* refused(keep("build", "review", "tests", "decide"))).toBe(
          "This is the drawing as it is now.",
        );
        // These belong to the person, or to the project.
        for (const field of ["goal", "values", "copyFiles", "prepareCommand"]) {
          expect(yield* refused([...three, style], { [field]: "x" })).toContain(field);
        }
        const secret = { ...style, command: `npm run lint --token ${key}` };
        expect(yield* refused([...three, secret])).toContain("has a key in it");
      }),
  );

  onServer("can take the format and the rules first, and saves nothing by it", (place, server) =>
    Effect.gen(function* () {
      const { workId, chatId } = yield* afterBuild(place, server);
      const guide = yield* Effect.flatMap(WorkflowProposing, (one) => one.guide(chatId));
      expect(guide).toContain("Step kinds");
      expect(guide).toContain('Leave "effort" out, unless the person asks for one');
      expect(guide).toContain("Models of codex: gpt-6-luna");
      expect((yield* server.listProposals({ workId })).proposals).toEqual([]);
    }),
  );

  onServer("comes only from the chat about that work", (place, server) =>
    Effect.gen(function* () {
      const { workId } = yield* afterBuild(place, server);
      for (const chatId of ["chat-build", "chat-of-somebody", "workflow-chat:other"]) {
        const { message } = yield* Effect.flip(proposes(chatId, withStyle));
        expect(message).toBe("This chat is about no workflow.");
      }
      expect((yield* server.listProposals({ workId })).proposals).toEqual([]);
    }),
  );

  onServer(
    "works before the first run and after the end too, and never in the archive",
    (place, server) =>
      Effect.gen(function* () {
        withRealChanges(place);
        const { workId } = yield* createWork(server);
        const chatId = yield* talks(place, server, workId);
        yield* reads(chatId, {});
        yield* proposes(chatId, withStyle);
        expect(yield* newest(server, workId)).toMatchObject({ runId: null, can: { on: "draft" } });
        yield* server.archiveWork({ workId, archived: true });
        expect((yield* Effect.flip(proposes(chatId, withStyle))).message).toContain("archive");
        expect(yield* newest(server, workId)).toMatchObject({
          can: null,
          cannot: { message: "This work is in the archive." },
        });

        const over = yield* afterEnd(place, server);
        yield* readsAndProposes(over.chatId, withStyle);
        const { can } = yield* newest(server, over.workId);
        expect(can).toMatchObject({ on: "afterEnd", toRun: ["lint"] });
      }),
  );
});
