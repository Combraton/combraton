// What a work and its proposals say of each change afterwards: when it was made, by which proposal, and
// what a press on "Take it back" really put back. The pages guess nothing of it.
import type { Workflow } from "@combraton/drawing";
import type { ProposalInList } from "@combraton/drawing/views";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import type { Handlers } from "../src/index.ts";
import { started } from "./examples.ts";
import { onServer } from "./more-runs.ts";
import { inDatabase } from "./old-folders.ts";
import { applied, proposes, reads, talks, toPress, withStyle } from "./proposals.ts";
import { createWork, makeTestPlace, pushAll, type TestPlace, watchUntil } from "./testkit.ts";

const all = ["build", "review", "tests", "decide"];
/** The small drawing with something else in one step, as an agent proposes it. */
const only = (id: string, more: object) => ({
  steps: all.map((one) => (one === id ? { id, ...more } : { id: one })),
});
/** The same by hand. */
const withStep = (id: string, more: object) => (workflow: Workflow) =>
  ({
    ...workflow,
    steps: workflow.steps.map((step) => (step.id === id ? { ...step, ...more } : step)),
  }) as Workflow;

const now = (server: Handlers, workId: string) => watchUntil(server, workId, () => true);

const byHand = Effect.fnUntraced(function* (
  server: Handlers,
  workId: string,
  edit: (workflow: Workflow) => Workflow,
) {
  const { workflow, version, values } = yield* now(server, workId);
  if (workflow === null) throw new Error("There is no drawing.");
  yield* server.changeWorkflow({ workId, basedOn: version, workflow: edit(workflow), values });
});

const apply = Effect.fnUntraced(function* (
  server: Handlers,
  { workId, chatId }: { readonly workId: string; readonly chatId: string },
  proposed: Readonly<Record<string, unknown>>,
) {
  yield* reads(chatId, {});
  yield* proposes(chatId, proposed);
  yield* server.applyProposal(yield* toPress(server, workId));
});

const draft = Effect.fnUntraced(function* (place: TestPlace, server: Handlers) {
  const { workId } = yield* createWork(server);
  return { workId, chatId: yield* talks(place, server, workId) };
});

/** The newest proposal as a line of the list. */
const listed = Effect.fnUntraced(function* (server: Handlers, workId: string) {
  const [last] = (yield* server.listProposals({ workId })).proposals;
  if (last === undefined) throw new Error("There is no proposal.");
  return last satisfies ProposalInList;
});

const other = { brief: "Look for slow code too." };

describe("the last change of a work", () => {
  onServer(
    "says which proposal made it, and an Undo after it is a change by hand",
    (place, server) =>
      Effect.gen(function* () {
        const work = yield* draft(place, server);
        const { workId } = work;
        const { workflow: before } = yield* now(server, workId);
        yield* apply(server, work, only("review", other));
        const { proposalId, decidedAt } = yield* listed(server, workId);
        const view = yield* now(server, workId);
        expect(view.lastChanged?.proposalId).toBe(proposalId);
        expect(view).not.toHaveProperty("changedByHandAt");

        yield* byHand(server, workId, () => before as Workflow);
        const undone = yield* now(server, workId);
        expect(undone.lastChanged).toEqual({ at: undone.changedByHandAt });
        expect(Date.parse(undone.changedByHandAt ?? "")).toBeGreaterThanOrEqual(
          Date.parse(decidedAt ?? ""),
        );
      }),
  );

  onServer("is the taking back until somebody changes it by hand", (place, server) =>
    Effect.gen(function* () {
      const work = yield* draft(place, server);
      const { workId } = work;
      yield* apply(server, work, withStyle);
      yield* server.takeBackProposal(yield* toPress(server, workId));
      const { proposalId } = yield* listed(server, workId);
      const back = yield* now(server, workId);
      expect(back.lastChanged?.proposalId).toBe(proposalId);
      expect(back).not.toHaveProperty("changedByHandAt");
      yield* byHand(server, workId, withStep("tests", { command: "npm run mine" }));
      const view = yield* now(server, workId);
      expect(view.lastChange).toContain("npm run mine");
      expect(view.lastChanged).toEqual({ at: view.changedByHandAt });
    }),
  );

  onServer("keeps its own time when a proposal only gives a step another name", (place, server) =>
    Effect.gen(function* () {
      const work = yield* draft(place, server);
      const { workId } = work;
      yield* byHand(server, workId, withStep("tests", { command: "npm run mine" }));
      const { lastChange, lastChanged } = yield* now(server, workId);
      yield* apply(server, work, only("review", { name: "Read the change" }));
      expect(yield* now(server, workId)).toMatchObject({ lastChange, lastChanged });
    }),
  );

  onServer("knows a change by hand of which there is no sentence", (place, server) =>
    Effect.gen(function* () {
      const work = yield* draft(place, server);
      const { workId } = work;
      yield* apply(server, work, only("review", other));
      const { lastChanged } = yield* now(server, workId);
      yield* byHand(server, workId, withStep("review", { name: "Read it" }));
      const view = yield* now(server, workId);
      expect(view.lastChanged).toEqual(lastChanged);
      expect(view.changedByHandAt).toEqual(expect.any(String));
    }),
  );

  onServer("says the same of a run whose drawing was changed", (place, server) =>
    Effect.gen(function* () {
      const { workId } = yield* applied(place, server);
      const { proposalId, decidedAt } = yield* listed(server, workId);
      expect((yield* now(server, workId)).lastChanged).toEqual({ at: decidedAt, proposalId });
      yield* server.takeBackProposal(yield* toPress(server, workId));
      const { takenBack } = yield* listed(server, workId);
      const view = yield* now(server, workId);
      expect(view.lastChanged).toEqual({ at: takenBack?.at, proposalId });
      expect(view).not.toHaveProperty("changedByHandAt");
    }),
  );
});

describe("a proposal that was taken back", () => {
  onServer("keeps the line of the Apply, and has its own beside it", (place, server) =>
    Effect.gen(function* () {
      const work = yield* draft(place, server);
      const { workId } = work;
      yield* apply(server, work, withStyle);
      const before = yield* listed(server, workId);
      yield* server.takeBackProposal(yield* toPress(server, workId));
      const { takenBack, ...line } = yield* listed(server, workId);
      const { asMade: _asMade, ...kept } = before;
      expect(line).toEqual({ ...kept, state: "takenBack" });
      expect(takenBack).toMatchObject({
        steps: [{ stepId: "lint", what: "removed", name: "Check the style" }],
        left: [],
      });
      expect(takenBack?.changes.join(" ")).toContain("Check the style");
      expect(Date.parse(takenBack?.at ?? "")).toBeGreaterThanOrEqual(
        Date.parse(line.decidedAt ?? ""),
      );
    }),
  );

  onServer("names what stayed, when only a part of it went back", (place, server) =>
    Effect.gen(function* () {
      const steps = [
        { id: "build" },
        { id: "review", ...other },
        { id: "tests", command: "npm run test:all" },
        { id: "decide" },
      ];
      const { workId, runId } = yield* applied(place, server, { steps });
      const { decidedAt } = yield* listed(server, workId);
      yield* pushAll(place, runId, [started("review")]);
      yield* watchUntil(server, workId, ({ runs }) => runs[0]?.steps[1]?.state === "working");
      yield* server.takeBackProposal(yield* toPress(server, workId));
      const line = yield* listed(server, workId);
      expect(line).toMatchObject({ state: "takenBack", decidedAt });
      expect(line.steps?.map(({ stepId }) => stepId)).toEqual(["review", "tests"]);
      expect(line.takenBack).toMatchObject({
        steps: [{ stepId: "tests", what: "changed", name: "Login tests" }],
        left: [
          {
            stepId: "review",
            name: "Review the change",
            why: "“Review the change” has begun already, so it stays as it is.",
          },
        ],
      });
    }),
  );
});

describe("what was saved before the app kept this", () => {
  it.live("reads right, and says nothing that nobody knows", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { workId, runId } = yield* place.whileOpen((server) => applied(place, server));
      const { decidedAt } = yield* place.whileOpen((server) => listed(server, workId));
      yield* inDatabase(place, (sql) =>
        Effect.all([
          sql`ALTER TABLE works DROP COLUMN last_changed_json`,
          sql`ALTER TABLE works DROP COLUMN changed_by_hand_at`,
          sql`ALTER TABLE proposals DROP COLUMN taken_back_json`,
          // What came after it has to go too, or it does not run again.
          sql`ALTER TABLE proposals DROP COLUMN goal`,
          sql`DELETE FROM combraton_server_migrations
              WHERE name IN ('when_changed', 'goals_of_proposals')`,
        ]),
      );
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const view = yield* now(server, workId);
          expect(view.lastChange).toContain("Check the style");
          expect(view).not.toHaveProperty("lastChanged");
          expect(view).not.toHaveProperty("changedByHandAt");
          expect(yield* listed(server, workId)).toMatchObject({ state: "applied", decidedAt });
        }),
      );
      // So it stood there when the old app took it back, with the time of that over the other one.
      const at = "2026-12-29T09:00:00.000Z";
      yield* inDatabase(
        place,
        (sql) => sql`UPDATE proposals SET state = 'takenBack', decided_at = ${at}`,
      );
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const line = yield* listed(server, workId);
          expect(line).toMatchObject({ runId, state: "takenBack", decidedAt: at });
          expect(line).not.toHaveProperty("takenBack");
        }),
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );
});

describe("the steps of an applied proposal that are still as it made them", () => {
  onServer(
    "are fewer once the person changes one by hand, and are all there again",
    (place, server) =>
      Effect.gen(function* () {
        const work = yield* draft(place, server);
        const { workId } = work;
        const asMade = Effect.map(listed(server, workId), (line) => line.asMade);
        const { workflow: before } = yield* now(server, workId);
        yield* apply(server, work, {
          steps: [...only("review", other).steps, withStyle.steps.at(-1)],
        });
        const { workflow: after } = yield* now(server, workId);
        expect(yield* asMade).toEqual(["review", "lint"]);
        yield* byHand(server, workId, withStep("review", { brief: "Do nothing." }));
        expect(yield* asMade).toEqual(["lint"]);
        yield* byHand(server, workId, () => before as Workflow);
        expect(yield* asMade).toEqual([]);
        yield* byHand(server, workId, () => after as Workflow);
        expect(yield* asMade).toEqual(["review", "lint"]);
      }),
  );

  onServer("are those of the drawing of its run", (place, server) =>
    Effect.gen(function* () {
      const { workId } = yield* applied(place, server);
      expect((yield* listed(server, workId)).asMade).toEqual(["lint"]);
      yield* server.takeBackProposal(yield* toPress(server, workId));
      expect(yield* listed(server, workId)).not.toHaveProperty("asMade");
    }),
  );
});
