// What the agent in the chat about a workflow reads of steps that this run did not do itself.
import { withChatInFront } from "@combraton/drawing";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { WorkflowReading } from "../src/index.ts";
import { stateText } from "../src/workflow-texts.ts";
import { checked, reviewed, runRecord, started, workflow, workRecord } from "./examples.ts";
import { firstRun, givenUp, onServer } from "./more-runs.ts";
import { talkAbout } from "./talk-about-work.ts";

const build = '- build: "Mend the login", by Codex, done';

describe("a step that was taken over", () => {
  onServer(
    "is told as one of an older run, in the first message, the state and the step",
    Effect.fnUntraced(function* (place, server) {
      const failed = [...reviewed, started("tests"), checked(0), started("decide"), givenUp];
      const { workId, runId } = yield* firstRun(place, server, failed);
      yield* server.startFromStep({ runId, stepId: "tests", seen: 1, number: 2 });
      const chat = yield* talkAbout(server, workId);
      const read = yield* WorkflowReading;
      const from = `${build}, taken over from an older run`;
      expect(yield* read.state(chat, {})).toContain(`${from}: "build is ready"`);
      expect(yield* read.step(chat, { stepId: "build" })).toContain(`${from}: "build is ready"`);
      expect(yield* read.state(chat, {})).not.toMatch(/- tests: .*taken over/);
      expect(place.agents.talk.begun[0]?.text).toContain(`${from}\n`);
    }),
  );

  onServer(
    "is told as one of the first path, on the new path",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId } = yield* firstRun(place, server);
      yield* server.branchFrom({ runId, stepId: "tests", kind: "branch", note: "", by: null });
      const chat = yield* talkAbout(server, workId);
      const state = yield* (yield* WorkflowReading).state(chat, {});
      const [first, second] = state.split("# The new path");
      expect(first).toContain(`${build}, round 1: "build is ready"`);
      expect(second).toContain(`${build}, taken over from the first path: "build is ready"`);
    }),
  );

  it("is told as a chat of the person, where the work began in one", () => {
    const drawing = withChatInFront(workflow, "claude");
    const [card] = drawing.steps;
    const reused = [{ stepId: card!.id, result: "", chatId: null, said: "" }];
    const run = runRecord({ plan: { ...runRecord().plan, workflow: drawing, reused } });
    expect(stateText(workRecord, [run], { isShort: false })).toContain(
      'done, from a chat of the person: "The chat is gone, so nothing was taken from it."',
    );
  });
});
