import type { Workflow } from "@combraton/drawing";
import type { ProjectSetup } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";

import { type Handlers, migrations } from "../src/index.ts";
import { answers, askAgain, good, says } from "./drawing-agents.ts";
import { workflow } from "./examples.ts";
import {
  createWork,
  layerDatabase,
  makeTestPlace,
  projectId,
  pushAll,
  runStateIs,
  setup,
  watchUntil,
} from "./testkit.ts";

const withName = (name: string): Workflow => ({ ...workflow, name });
const nothingToPrepare: ProjectSetup = { prepareCommand: null, copyFiles: [] };
const workOf = (server: Handlers, workId: string) => watchUntil(server, workId, () => true);
const versionOf = (server: Handlers, workId: string) =>
  Effect.map(workOf(server, workId), ({ version }) => version);

const twoBlanks: Workflow = {
  ...workflow,
  blanks: [
    { id: "day", ask: "On which day?", example: "Sunday" },
    { id: "zone", ask: "In which zone?", example: "UTC" },
  ],
  steps: workflow.steps.map((step) =>
    step.kind === "agent" ? { ...step, brief: "Mend {{day}} in {{zone}}." } : step,
  ),
};

describe("the number of a drawing", () => {
  it.live("goes up with the drawing and with its answers, and with nothing else", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* createWork(server);
          expect(yield* versionOf(server, workId)).toBe(1);
          const save = (basedOn: number, name: string, values: Record<string, string> = {}) =>
            server.changeWorkflow({ workId, basedOn, workflow: withName(name), values });
          expect(yield* save(1, "Mend it")).toMatchObject({ version: 2 });
          expect(yield* save(2, "Mend it")).toMatchObject({ version: 2, change: null });
          expect(yield* save(2, "Mend it", { day: "Sunday" })).toMatchObject({ version: 3 });
          expect(yield* versionOf(server, workId)).toBe(3);

          place.agents.answer = answers(place, says(good));
          yield* askAgain(server, workId);
          expect(yield* versionOf(server, workId)).toBe(4);
          // The agent leaves it as it is, and then gives nothing.
          place.agents.answer = answers(place, says(good), says("?"), says("?"), says("?"));
          yield* askAgain(server, workId);
          yield* askAgain(server, workId);
          expect(yield* versionOf(server, workId)).toBe(4);

          yield* server.archiveWork({ workId, archived: true });
          yield* server.archiveWork({ workId, archived: false });
          yield* server.saveProjectSetup({ projectId, setup });
          const { runId } = yield* server.startRun({ workId, seen: 4 });
          yield* watchUntil(server, workId, ({ runs }) => runs[0]?.now === "The next step starts.");
          yield* pushAll(place, runId, [{ type: "finished" }]);
          expect((yield* watchUntil(server, workId, runStateIs("done"))).version).toBe(4);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("lets two pages fill two blanks at once and lose neither", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const from = { kind: "workflow", workflow: twoBlanks } as const;
          const made = yield* server.createWork({ projectId, goal: "Go", from, chatId: null });
          const edit = { workId: made.workId, workflow: twoBlanks };
          const both = [{ day: "Sunday" }, { zone: "UTC" }];
          const [first, second] = yield* Effect.forEach(
            both,
            (values) => Effect.exit(server.changeWorkflow({ ...edit, basedOn: 1, values })),
            { concurrency: 2 },
          );
          expect([first?._tag, second?._tag].toSorted()).toEqual(["Failure", "Success"]);
          const refused = yield* Effect.flip(
            server.changeWorkflow({ ...edit, basedOn: 1, values: { zone: "CET" } }),
          );
          expect(refused).toMatchObject({
            reason: "notNow",
            message: "This drawing was changed somewhere else in the meantime.",
          });
          const { version, values } = yield* workOf(server, made.workId);
          const later = first?._tag === "Failure" ? both[0] : both[1];
          const all = { ...values, ...later };
          yield* server.changeWorkflow({ ...edit, basedOn: version, values: all });
          expect(yield* workOf(server, made.workId)).toMatchObject({
            version: 3,
            values: { day: "Sunday", zone: "UTC" },
          });
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("starts nothing when the person looked at an older one", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* server.saveProjectSetup({ projectId, setup: nothingToPrepare });
          const { workId } = yield* createWork(server);
          const values = { day: "Sunday" };
          yield* server.changeWorkflow({ workId, basedOn: 1, workflow, values });
          const refused = yield* Effect.flip(server.startRun({ workId, seen: 1 }));
          expect(refused).toMatchObject({
            reason: "notNow",
            message: "This drawing has changed since you looked at it.",
            nextAction: "Look at it again, then press Run.",
          });
          expect((yield* workOf(server, workId)).runs).toEqual([]);
          yield* server.startRun({ workId, seen: 2 });
          expect((yield* workOf(server, workId)).runs).toHaveLength(1);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("is 1 for a work that was saved before drawings had numbers", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      // Only what came before: a database never gets a migration that is older than its newest one.
      const older = Object.fromEntries(
        Object.entries(migrations).filter(([name]) => name < "0005"),
      );
      yield* Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const row = {
          work_id: "old",
          project_id: projectId,
          goal: "Go",
          title: "Mend the login",
          origin_json: '{"kind":"person"}',
          drawing_state: "draft",
          started_from_chat: null,
          started_from_step: null,
          workflow_json: good,
          values_json: "{}",
          sent_back: 0,
          last_change: null,
          archived: 0,
          created_at: "2026-12-24T09:00:00.000Z",
          updated_at: "2026-12-24T09:00:00.000Z",
        };
        yield* sql`INSERT INTO works ${sql.insert(row)}`;
      }).pipe(Effect.provide(Layer.fresh(layerDatabase(place.database, older))));
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          expect(yield* workOf(server, "old")).toMatchObject({ version: 1, workflow, goal: "Go" });
          const edit = { workId: "old", basedOn: 1, workflow: withName("Mend it"), values: {} };
          expect(yield* server.changeWorkflow(edit)).toMatchObject({ version: 2 });
        }),
      );
    }).pipe(Effect.scoped),
  );
});
