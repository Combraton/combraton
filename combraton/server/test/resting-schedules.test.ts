// The look at the clock costs next to nothing while nothing is due, and still sees every change soon.
import { describe, expect } from "@effect/vitest";
import * as Effect from "effect/Effect";

import type { Handlers } from "../src/index.ts";
import { workflow } from "./examples.ts";
import { onServer } from "./more-runs.ts";
import { lastRun, lookAt, scheduled, scheduleNow, switchOn } from "./schedules.ts";
import { projectId, setup, type TestPlace } from "./testkit.ts";

/** Counts how often a look asks where the project is. Each closer look does that once. */
const countCloseLooks = ({ projects }: TestPlace) => {
  const { folderOf } = projects;
  const seen = { looks: 0 };
  Object.assign(projects, {
    folderOf: (id: string) => {
      seen.looks += 1;
      return folderOf(id);
    },
  });
  return seen;
};

/** A schedule that was looked at closely at 08:10, when nothing was due. */
const resting = Effect.fnUntraced(function* (place: TestPlace, server: Handlers) {
  const workId = yield* scheduled(server);
  yield* lookAt(place, "28 08:10:00");
  return workId;
});

const whyNow = (server: Handlers, workId: string) =>
  Effect.map(scheduleNow(server, workId), ({ paused }) => paused?.why ?? null);

describe("while nothing is due", () => {
  onServer(
    "a schedule is looked at closely once a minute, and not every five seconds",
    Effect.fnUntraced(function* (place, server) {
      yield* resting(place, server);
      const seen = countCloseLooks(place);
      for (const second of ["05", "20", "35", "55"]) yield* lookAt(place, `28 08:10:${second}`);
      expect(seen.looks).toBe(0);
      yield* lookAt(place, "28 08:11:00");
      expect(seen.looks).toBe(1);
      yield* lookAt(place, "28 08:11:05");
      expect(seen.looks).toBe(1);
    }),
  );

  onServer(
    "it still starts at the first look after its time",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* resting(place, server);
      yield* lookAt(place, "28 08:59:58");
      yield* lookAt(place, "28 09:00:00");
      yield* lastRun(server, workId, 1);
    }),
  );
});

describe("the next look, five seconds later, sees", () => {
  onServer(
    "another command that gets the folder ready",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* resting(place, server);
      yield* server.saveProjectSetup({ projectId, setup: { ...setup, prepareCommand: "make" } });
      yield* lookAt(place, "28 08:10:05");
      expect(yield* whyNow(server, workId)).toBe("folderSetupChanged");
    }),
  );

  onServer(
    "another drawing",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* resting(place, server);
      const other = { ...workflow, name: "Another name" };
      yield* server.changeWorkflow({ workId, basedOn: 1, workflow: other, values: {} });
      yield* lookAt(place, "28 08:10:05");
      expect(yield* whyNow(server, workId)).toBe("drawingChanged");
    }),
  );

  onServer(
    "that the work was put in the archive",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* resting(place, server);
      yield* server.archiveWork({ workId, archived: true });
      yield* lookAt(place, "28 08:10:05");
      expect(yield* whyNow(server, workId)).toBe("archived");
    }),
  );

  onServer(
    "an earlier time that the person chose",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* resting(place, server);
      yield* switchOn(server, workId, { kind: "days", at: "08:11", weekdays: [1] });
      yield* lookAt(place, "28 08:10:05");
      yield* lookAt(place, "28 08:11:00");
      yield* lastRun(server, workId, 1);
    }),
  );
});

describe("within a minute", () => {
  onServer(
    "it sees that the project has another folder",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* resting(place, server);
      Object.assign(place.projects, { folderOf: () => Effect.succeed(`${place.project} two`) });
      yield* lookAt(place, "28 08:10:55");
      expect(yield* whyNow(server, workId)).toBeNull();
      yield* lookAt(place, "28 08:11:00");
      expect(yield* whyNow(server, workId)).toBe("folderSetupChanged");
    }),
  );
});
