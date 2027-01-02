// A command can hold a key. Whoever says yes to it sees it whole, and no other sentence about the
// schedule shows it: they stand in lists too, and on a paired phone.
import { type Workflow } from "@combraton/drawing";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import type { Handlers } from "../src/index.ts";
import { workflow } from "./examples.ts";
import { onServer } from "./more-runs.ts";
import { inDatabase } from "./old-folders.ts";
import { atNine, lookAt, scheduled, scheduleNow, shown, switchOn } from "./schedules.ts";
import { makeTestPlace, projectId, setup } from "./testkit.ts";

// Put together here, so that no file of ours holds anything that looks like a real key.
const start = ["sk", "ant", "Zq7Vn2Kd"].join("-");
const key = `${start}abcdefghijklmnopqrstuvwx`;
const other = key.replace("Zq7", "Yp6");

const withCommand = (command: string): Workflow => ({
  ...workflow,
  steps: workflow.steps.map((step) => (step.kind === "check" ? { ...step, command } : step)),
});

const draw = Effect.fnUntraced(function* (server: Handlers, workId: string, command: string) {
  const { version } = yield* shown(server, workId);
  const next = { workflow: withCommand(command), values: {} };
  yield* server.changeWorkflow({ workId, basedOn: version, ...next });
});

describe("a key in a command", () => {
  onServer(
    "that gets the folder ready stands only in the command to read",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server);
      const prepareCommand = `API_KEY=${key} pnpm install`;
      yield* server.saveProjectSetup({ projectId, setup: { ...setup, prepareCommand } });
      yield* lookAt(place, "28 08:01");
      const said =
        "The command that gets a new folder ready is “API_KEY=[hidden] pnpm install” now.";
      expect((yield* scheduleNow(server, workId)).paused?.text).toBe(said);
      const { agree, since } = yield* server.toSchedule({ workId, times: atNine });
      expect(since?.changes).toEqual([said]);
      expect(agree.commands[0]).toEqual({ stepId: null, command: prepareCommand });
    }),
  );

  onServer(
    "of a step does so too, also where a sentence cuts the command in the middle of the key",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server);
      const command = (value: string) => `npm run check -- --shop harbour --with ${value}`;
      yield* draw(server, workId, command(key));
      yield* lookAt(place, "28 08:01");
      const { agree, since } = yield* server.toSchedule({ workId, times: atNine });
      const told = JSON.stringify([yield* scheduleNow(server, workId), since?.changes]);
      expect(told).toContain("npm run check");
      expect(told).not.toContain(start);
      expect(agree.commands[1]?.command).toBe(command(key));
      // Another key is another command, and that is said.
      yield* switchOn(server, workId);
      yield* draw(server, workId, command(other));
      yield* lookAt(place, "28 08:02");
      const said = "A key or a password in the drawing is another one now.";
      expect((yield* scheduleNow(server, workId)).paused?.text).toBe(said);
      const next = yield* server.toSchedule({ workId, times: atNine });
      expect(next.since?.changes).toEqual([said]);
      expect(next.agree.commands[1]?.command).toBe(command(other));
    }),
  );

  it.live("is on no page and in no list when it was saved with a reason", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const workId = yield* place.whileOpen((server) => scheduled(server));
      const text = `It broke with ${key} in it.`;
      const at = "2026-12-28T09:00:00.000Z";
      const paused = JSON.stringify({ why: "cannotStart", text, at });
      yield* inDatabase(place, (sql) => sql`UPDATE schedules SET paused_json = ${paused}`);
      yield* inDatabase(
        place,
        (sql) => sql`INSERT INTO schedule_times (work_id, due_at, state, text, count, since_at)
          VALUES (${workId}, ${at}, 'refused', ${text}, 1, ${at})`,
      );
      yield* place.whileOpen((server) =>
        Effect.gen(function* () {
          const list = yield* Stream.runHead(server.watchAllWork({}));
          const pages = JSON.stringify([yield* shown(server, workId), list]);
          // Twice on the page of the work, and twice in the row of the list.
          expect(pages.split("It broke with [hidden] in it.")).toHaveLength(5);
          expect(pages).not.toContain(key);
        }),
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );
});
