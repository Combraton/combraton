// The person changes the goal of a copy before its first run, for example after a slip.
import type { Workflow } from "@combraton/drawing";
import { describe, expect } from "@effect/vitest";
import * as Effect from "effect/Effect";

import type { Handlers } from "../src/index.ts";
import { desk, end, run, told } from "./desk.ts";
import { workflow } from "./examples.ts";
import { finished, onServer } from "./more-runs.ts";
import { withLint } from "./plans.ts";
import {
  newest,
  proposes,
  reads,
  talks,
  toPress,
  withRealChanges,
  withStyle,
} from "./proposals.ts";
import { lookAt, scheduleNow, switchOn } from "./schedules.ts";
import { lastStart } from "./second-path.ts";
import { createWork, projectId, pushAll, setup, type TestPlace, watchUntil } from "./testkit.ts";

const slip = "The login fails on Mundays.";
const right = "The login fails on Mondays.";

const shown = (server: Handlers, workId: string) => watchUntil(server, workId, () => true);

/** A copy of a work that never ran, with a slip in its goal. */
const copied = Effect.fnUntraced(function* (server: Handlers) {
  yield* server.saveProjectSetup({ projectId, setup });
  const { workId } = yield* createWork(server);
  return (yield* server.copyWork({ workId, seen: 1, goal: slip })).workId;
});

/** A copy whose goal is the answer to the first question of its drawing. */
const copiedWithBlank = Effect.fnUntraced(function* (server: Handlers) {
  yield* server.saveProjectSetup({ projectId, setup });
  const blanks = [
    { id: "what", ask: "What is broken?", example: "the menu" },
    { id: "place", ask: "Where are its tests?", example: "src/menu" },
  ];
  const drawing: Workflow = { ...workflow, name: "Mend {{what}}", blanks };
  const values = { what: "the login", place: "src/login" };
  const from = { kind: "workflow", workflow: drawing, values } as const;
  const { workId } = yield* server.createWork({ projectId, goal: "", from, chatId: null });
  return (yield* server.copyWork({ workId, seen: 1, goal: slip })).workId;
});

/** The same with a proposal of the agent in its chat, made for the goal with the slip. */
const withProposal = Effect.fnUntraced(function* (place: TestPlace, server: Handlers) {
  withRealChanges(place);
  const workId = yield* copied(server);
  const chatId = yield* talks(place, server, workId);
  yield* reads(chatId, {});
  yield* proposes(chatId, withStyle);
  return { workId, chatId };
});

describe("another goal for a copy", () => {
  onServer(
    "stands in the place of the old one, and nothing else of the copy is different",
    Effect.fnUntraced(function* (_place, server) {
      const workId = yield* copied(server);
      const before = yield* shown(server, workId);
      yield* server.changeCopyGoal({ workId, seen: 1, goal: ` ${right} ` });
      expect(yield* shown(server, workId)).toEqual({
        ...before,
        goal: right,
        version: 2,
        lastChange: "You changed the goal.",
        lastChanged: { at: expect.any(String) },
      });
    }),
  );

  onServer(
    "is the answer to the first question where the old one was that",
    Effect.fnUntraced(function* (_place, server) {
      const workId = yield* copiedWithBlank(server);
      yield* server.changeCopyGoal({ workId, seen: 1, goal: right });
      const now = yield* shown(server, workId);
      expect(now).toMatchObject({
        goal: right,
        values: { what: right, place: "src/login" },
        title: `Copy of Mend ${right}`,
        version: 2,
        lastChange: "You changed the goal.",
        changedByHand: true,
      });
      expect(now.changedByHandAt).toBe(now.lastChanged?.at);
    }),
  );

  onServer(
    "is the last change, and an edit from before it keeps its time",
    Effect.fnUntraced(function* (_place, server) {
      const workId = yield* copied(server);
      yield* server.changeWorkflow({ workId, basedOn: 1, workflow: withLint, values: {} });
      const { lastChanged: edited } = yield* shown(server, workId);
      yield* server.changeCopyGoal({ workId, seen: 2, goal: right });
      const { lastChange, lastChanged, ...now } = yield* shown(server, workId);
      expect(lastChange).toBe("You changed the goal.");
      expect(Date.parse(lastChanged!.at)).toBeGreaterThanOrEqual(Date.parse(edited!.at));
      expect(now).toMatchObject({ changedByHand: true, changedByHandAt: edited!.at });
    }),
  );

  onServer(
    "is no change where it is the same as before",
    Effect.fnUntraced(function* (_place, server) {
      const workId = yield* copied(server);
      yield* server.changeCopyGoal({ workId, seen: 1, goal: slip });
      expect(yield* shown(server, workId)).toMatchObject({ version: 1, lastChange: null });
    }),
  );

  onServer(
    "stops a Run of a window that still shows the old goal",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* copied(server);
      yield* server.changeCopyGoal({ workId, seen: 1, goal: right });
      const old = yield* Effect.flip(server.startRun({ workId, seen: 1 }));
      expect(old.message).toBe("This drawing has changed since you looked at it.");
      expect((yield* shown(server, workId)).runs).toEqual([]);
      const { runId } = yield* server.startRun({ workId, seen: 2 });
      expect((yield* lastStart(place, runId)).goal).toBe(right);
    }),
  );

  onServer(
    "is what the person wrote, and the old one no longer is",
    Effect.fnUntraced(function* (place, server) {
      const first = yield* desk(place, server, "Mend the login");
      const copy = yield* server.copyWork({ workId: first.workId, seen: 1, goal: slip });
      yield* server.changeCopyGoal({ workId: copy.workId, seen: 1, goal: right });
      const at = { ...first, workId: copy.workId };
      yield* end(at, yield* run(at), { quote: right });
      expect(yield* told(at)).toEqual([right]);
    }),
  );
});

describe("the goal stays", () => {
  const triesOn = (server: Handlers, workId: string, how: { seen?: number; goal?: string } = {}) =>
    Effect.flip(server.changeCopyGoal({ workId, seen: 1, goal: right, ...how }));

  onServer(
    "where the new one is empty, or the copy was changed since",
    Effect.fnUntraced(function* (_place, server) {
      const workId = yield* copied(server);
      expect((yield* triesOn(server, workId, { goal: " \n" })).message).toBe(
        "There is no goal yet.",
      );
      const old = yield* triesOn(server, workId, { seen: 0 });
      expect([old.message, old.nextAction]).toEqual([
        "This drawing has changed since you looked at it.",
        "Look at it again, then change the goal once more.",
      ]);
      expect(yield* shown(server, workId)).toMatchObject({ goal: slip, version: 1 });
    }),
  );

  onServer(
    "of work that is no copy",
    Effect.fnUntraced(function* (_place, server) {
      const { workId } = yield* createWork(server);
      const before = yield* shown(server, workId);
      expect((yield* triesOn(server, workId)).message).toBe(
        "Only the goal of a copy can be changed.",
      );
      expect(yield* shown(server, workId)).toEqual(before);
    }),
  );

  onServer(
    "of a copy that has run, also when that run is over",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* copied(server);
      const { runId } = yield* server.startRun({ workId, seen: 1 });
      const message = "This work has run already, so its goal stays.";
      expect((yield* triesOn(server, workId)).message).toBe(message);
      yield* pushAll(place, runId, [finished]);
      yield* watchUntil(server, workId, ({ runs }) => runs[0]?.endedAt !== null);
      expect((yield* triesOn(server, workId)).message).toBe(message);
      expect((yield* shown(server, workId)).goal).toBe(slip);
    }),
  );

  onServer(
    "while an agent changes the drawing",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* copied(server);
      place.agents.answer = () => Effect.never;
      yield* server.askForChange({ workId, words: "Leave the review out" });
      yield* watchUntil(server, workId, ({ state }) => state === "drawing");
      expect((yield* triesOn(server, workId)).message).toBe("An agent is drawing this right now.");
    }),
  );
});

describe("what was made for the old goal", () => {
  onServer(
    "is a proposal that stays, and that the person reads anew before they apply it",
    Effect.fnUntraced(function* (place, server) {
      const { workId, chatId } = yield* withProposal(place, server);
      const press = yield* toPress(server, workId);
      expect((yield* newest(server, workId)).hasMoved).toBe(false);
      yield* server.changeCopyGoal({ workId, seen: 1, goal: right });
      const late = yield* Effect.flip(server.applyProposal(press));
      expect(late.message).toBe("This workflow has changed since you looked at it.");
      expect(yield* newest(server, workId)).toMatchObject({ state: "open", hasMoved: true });
      const again = yield* Effect.flip(proposes(chatId, withStyle));
      expect(again.message).toBe("This workflow has changed since you looked at it.");
      yield* server.applyProposal(yield* toPress(server, workId));
      expect(yield* shown(server, workId)).toMatchObject({ goal: right, version: 3 });
    }),
  );

  onServer(
    "is a schedule that pauses, and says why",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* copied(server);
      yield* switchOn(server, workId);
      yield* server.changeCopyGoal({ workId, seen: 1, goal: right });
      yield* lookAt(place, "28 09:00:03");
      expect((yield* shown(server, workId)).runs).toEqual([]);
      expect((yield* scheduleNow(server, workId)).paused).toMatchObject({
        why: "drawingChanged",
        text: "The goal has changed.",
      });
    }),
  );
});
