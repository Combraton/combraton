// The chat about a workflow and its schedule: the agent can tell when it runs, and can change nothing
// there. A proposal that would pause the schedule says so before the press.
import { describe, expect } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { WorkflowReading } from "../src/index.ts";
import { ended, started, workflow } from "./examples.ts";
import { onServer } from "./more-runs.ts";
import {
  changesIn,
  ids,
  newest,
  proposes,
  reads,
  readsAndProposes,
  talks,
  toPress,
  withRealChanges,
  withStyle,
} from "./proposals.ts";
import { lastRun, lookAt, scheduled, scheduleNow, shown, switchOn } from "./schedules.ts";
import { createWork, pushAll, watchUntil } from "./testkit.ts";

const pauses =
  "This pauses the schedule: nothing starts by the clock until you read the new drawing and switch it on again.";

describe("what the agent in the chat about a workflow knows of its schedule", () => {
  onServer("is that there is none", (place, server) =>
    Effect.gen(function* () {
      const { workId } = yield* createWork(server);
      const chatId = yield* talks(place, server, workId);
      const { state } = yield* WorkflowReading;
      expect(yield* state(chatId, {})).toContain("# Its schedule\nIt has none");
    }),
  );

  onServer("is when it runs, in the zone of the computer, and what came of it", (place, server) =>
    Effect.gen(function* () {
      place.clock.zone = "Asia/Tokyo";
      const workId = yield* scheduled(server);
      const chatId = yield* talks(place, server, workId);
      const { state } = yield* WorkflowReading;
      const before = yield* state(chatId, {});
      expect(before).toContain("every day at 09:00");
      expect(before).toContain("Asia/Tokyo. A run may work for 60 minutes.");
      expect(before).toMatch(/Next time: Tue, 29 Dec 2026,? 09:00\./u);
      expect(before).toContain("No time was due yet.");
      expect(before).toContain("Only the person makes, changes, pauses or switches it on");

      yield* lookAt(place, "29 00:00:03");
      yield* lastRun(server, workId, 1);
      const after = yield* state(chatId, {});
      expect(after).toMatch(
        /- Tue, 29 Dec 2026,? 09:00: a run started, run 1\. "It started in time\."/u,
      );
      expect(after).toMatch(/Next time: Wed, 30 Dec 2026,? 09:00\./u);

      yield* server.pauseSchedule({ workId });
      const paused = yield* state(chatId, {});
      expect(paused).toMatch(/It is paused since .* and starts nothing: "You paused it\."/u);
      expect(paused).not.toContain("Next time");
      // Whole paths stand only on the person's own page.
      expect(paused).not.toContain(place.project);
    }),
  );
});

describe("a proposal for a workflow with a schedule", () => {
  onServer("says before the press that it pauses it, and then it is paused", (place, server) =>
    Effect.gen(function* () {
      const workId = yield* scheduled(server);
      const chatId = yield* talks(place, server, workId);
      yield* reads(chatId, {});
      expect(yield* proposes(chatId, withStyle)).toContain(`- ${pauses}`);
      const { can, changes } = yield* newest(server, workId);
      expect(can?.changes).toContain(pauses);
      expect(changes).toContain(pauses);
      expect((yield* scheduleNow(server, workId)).paused).toBeNull();

      yield* server.applyProposal(yield* toPress(server, workId));
      yield* lookAt(place, "28 09:00:03");
      yield* lastRun(server, workId, 0);
      const { paused } = yield* scheduleNow(server, workId);
      expect(paused).toMatchObject({ why: "drawingChanged" });
      // It pauses nothing any more.
      expect((yield* newest(server, workId)).can?.changes).not.toContain(pauses);
    }),
  );

  onServer("has to be looked at again when the schedule is switched on since", (place, server) =>
    Effect.gen(function* () {
      const workId = yield* scheduled(server);
      yield* server.pauseSchedule({ workId });
      const chatId = yield* talks(place, server, workId);
      yield* reads(chatId, {});
      yield* proposes(chatId, withStyle);
      const press = yield* toPress(server, workId);
      yield* switchOn(server, workId);
      yield* Effect.flip(server.applyProposal(press));
      expect((yield* newest(server, workId)).can?.changes).toContain(pauses);
      expect((yield* scheduleNow(server, workId)).paused).toBeNull();
    }),
  );

  onServer("cannot make, change or switch on a schedule", (place, server) =>
    Effect.gen(function* () {
      const workId = yield* scheduled(server);
      yield* server.pauseSchedule({ workId });
      const before = yield* scheduleNow(server, workId);
      const chatId = yield* talks(place, server, workId);
      yield* reads(chatId, {});
      for (const field of ["schedule", "times", "minutes", "paused"]) {
        const refused = yield* Effect.flip(proposes(chatId, { ...withStyle, [field]: "09:00" }));
        expect(refused.message).toContain(field);
      }
      expect(yield* scheduleNow(server, workId)).toEqual(before);
    }),
  );

  onServer("changes a run of the clock only after the press of the person", (place, server) =>
    Effect.gen(function* () {
      withRealChanges(place);
      const workId = yield* scheduled(server);
      yield* lookAt(place, "28 09:00:03");
      const runId = yield* lastRun(server, workId, 1);
      yield* watchUntil(server, workId, ({ runs }) => runs[0]?.now.includes("next step") ?? false);
      yield* pushAll(place, runId, [started("build"), ended("build")]);
      const chatId = yield* talks(place, server, workId);
      yield* readsAndProposes(chatId, withStyle);
      yield* lookAt(place, "28 09:05");
      expect(yield* changesIn(place, runId)).toEqual([]);
      expect((yield* shown(server, workId)).runs[0]?.workflow).toEqual(workflow);
      expect((yield* newest(server, workId)).can).toMatchObject({ on: "run", left: [] });
      expect((yield* newest(server, workId)).can?.changes).toContain(pauses);

      yield* server.applyProposal(yield* toPress(server, workId));
      expect(yield* changesIn(place, runId)).toHaveLength(1);
      yield* watchUntil(server, workId, ({ version }) => version === 2);
      yield* lookAt(place, "28 09:06");
      const view = yield* shown(server, workId);
      expect(ids(view.runs[0]?.workflow ?? workflow)).toContain("lint");
      expect(view.schedule?.paused).toMatchObject({ why: "drawingChanged" });
      yield* lookAt(place, "29 09:00:03");
      yield* lastRun(server, workId, 1);
    }),
  );
});
