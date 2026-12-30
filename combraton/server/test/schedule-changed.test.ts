// What a schedule would run is not always what the person said yes to the last time. Then the page of the
// next yes gets every difference from the server, and a schedule that stands still says it too.
import type { Workflow } from "@combraton/drawing";
import { describe, expect } from "@effect/vitest";
import * as Effect from "effect/Effect";

import type { Handlers } from "../src/index.ts";
import { workflow } from "./examples.ts";
import { onServer } from "./more-runs.ts";
import { atNine, lastRun, lookAt, scheduled, scheduleNow, shown, switchOn } from "./schedules.ts";
import { createWork, projectId, setup } from "./testkit.ts";

/** The same drawing with something else in one step. */
const withStep = (id: string, change: object): Workflow => ({
  ...workflow,
  steps: workflow.steps.map((step) => (step.id === id ? { ...step, ...change } : step)),
});
const byClaude = withStep("build", { agent: "claude" });

const draw = Effect.fnUntraced(function* (server: Handlers, workId: string, next: Workflow) {
  const { version } = yield* shown(server, workId);
  yield* server.changeWorkflow({ workId, basedOn: version, workflow: next, values: {} });
});

const prepares = (server: Handlers, prepareCommand: string) =>
  server.saveProjectSetup({ projectId, setup: { ...setup, prepareCommand } });

const changesOf = Effect.fnUntraced(function* (server: Handlers, workId: string) {
  return (yield* server.toSchedule({ workId, times: atNine })).since?.changes;
});

describe("before the next yes the person reads", () => {
  onServer(
    "nothing new where nothing is, and what was agreed to",
    Effect.fnUntraced(function* (_place, server) {
      yield* server.saveProjectSetup({ projectId, setup });
      const { workId } = yield* createWork(server);
      const { agree, since } = yield* server.toSchedule({ workId, times: atNine });
      expect(since).toBeNull();
      yield* switchOn(server, workId);
      const again = yield* server.toSchedule({ workId, times: atNine });
      expect(again.since).toEqual({ agreed: agree, changes: [] });
    }),
  );

  onServer(
    "each difference in a sentence, also when no command is another one",
    Effect.fnUntraced(function* (_place, server) {
      const workId = yield* scheduled(server);
      yield* server.pauseSchedule({ workId });
      yield* draw(server, workId, {
        ...byClaude,
        steps: byClaude.steps.map((step) =>
          step.id === "review" ? { ...step, name: "Look at the change" } : step,
        ),
      });
      const said = (yield* changesOf(server, workId)) ?? [];
      expect(said).toHaveLength(2);
      expect(said[0]).toContain("Claude Code");
      expect(said[1]).toContain("Look at the change");
      yield* server.saveProjectSetup({
        projectId,
        setup: { prepareCommand: "make", copyFiles: [".env", "keys.json"] },
      });
      expect(yield* changesOf(server, workId)).toEqual([
        ...said,
        "The command that gets a new folder ready is “make” now.",
        "Other ignored files are copied into a new folder now.",
      ]);
      // With the next yes all of it is agreed.
      yield* switchOn(server, workId);
      expect(yield* changesOf(server, workId)).toEqual([]);
    }),
  );

  onServer(
    "a line also when the drawing is the same again, or only its order is another one",
    Effect.fnUntraced(function* (_place, server) {
      const workId = yield* scheduled(server);
      yield* draw(server, workId, byClaude);
      yield* draw(server, workId, workflow);
      expect(yield* changesOf(server, workId)).toEqual([
        "The drawing was changed, and changed back.",
      ]);
      yield* draw(server, workId, { ...workflow, loops: workflow.loops.toReversed() });
      expect(yield* changesOf(server, workId)).toEqual([
        "In the drawing only the order of the list is different, or a space in a text.",
      ]);
    }),
  );
});

describe("why a schedule is paused is said anew", () => {
  const whyNow = Effect.fnUntraced(function* (server: Handlers, workId: string) {
    const { paused } = yield* scheduleNow(server, workId);
    return { why: paused?.why, text: paused?.text ?? "" };
  });

  onServer(
    "after a pause by hand, which stays one, and nothing starts",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server);
      yield* server.pauseSchedule({ workId });
      yield* lookAt(place, "28 08:01");
      expect(yield* whyNow(server, workId)).toEqual({ why: "you", text: "You paused it." });
      yield* draw(server, workId, byClaude);
      yield* lookAt(place, "28 08:01:05");
      const { why, text } = yield* whyNow(server, workId);
      expect(why).toBe("you");
      expect(text).toMatch(
        /^You paused it\. The workflow has changed since your yes: .*Claude Code/,
      );
      // Another change takes the place of the sentence and is not put behind it.
      yield* draw(server, workId, withStep("tests", { command: "npm run all" }));
      yield* lookAt(place, "28 08:01:10");
      const next = yield* whyNow(server, workId);
      expect(next.text).toMatch(
        /^You paused it\. The workflow has changed since your yes: .*npm run/,
      );
      expect(next.text).not.toContain("Claude Code");
      yield* lookAt(place, "28 09:00:03");
      yield* lastRun(server, workId, 0);
    }),
  );

  onServer(
    "after it paused itself, when more changes",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server);
      yield* draw(server, workId, withStep("build", { name: "Mend it" }));
      yield* lookAt(place, "28 08:01");
      const first = yield* whyNow(server, workId);
      expect(first).toEqual({
        why: "drawingChanged",
        text: "The words of the drawing have changed.",
      });
      yield* draw(server, workId, withStep("build", { name: "Mend it", agent: "claude" }));
      yield* prepares(server, "make");
      Object.assign(place.projects, { folderOf: () => Effect.succeed(`${place.project} two`) });
      yield* lookAt(place, "28 08:01:05");
      const { why, text } = yield* whyNow(server, workId);
      expect(why).toBe("drawingChanged");
      expect(text).toContain("Claude Code");
      expect(text).toContain("The folder of this project is another one now.");
      expect(text).toContain("The command that gets a new folder ready is “make” now.");
    }),
  );

  onServer(
    "when what gets its folder ready is as before, and it stays paused",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server);
      yield* prepares(server, "make");
      yield* lookAt(place, "28 08:01");
      expect((yield* whyNow(server, workId)).text).toContain("“make” now.");
      yield* server.saveProjectSetup({ projectId, setup });
      yield* lookAt(place, "28 08:01:05");
      expect(yield* whyNow(server, workId)).toEqual({
        why: "folderSetupChanged",
        text: "The setup of its folder was changed, and changed back.",
      });
      yield* lookAt(place, "28 09:00:03");
      yield* lastRun(server, workId, 0);
    }),
  );
});
