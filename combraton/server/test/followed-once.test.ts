// The drawing of a work goes along with a change of its run once, however often the log is read.
import { RunnerError } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type * as SqlClient from "effect/sql/SqlClient";

import type { Handlers } from "../src/index.ts";
import { started } from "./examples.ts";
import { inDatabase } from "./old-folders.ts";
import { more, withLint } from "./plans.ts";
import { makeTestPlace, runStateIs, startWork, type TestPlace, watchUntil } from "./testkit.ts";

const lost = new RunnerError({ why: "failed", message: "The runner did not start it." });
const byCodex = { type: "planChanged", proposedBy: "codex" } as const;
const first = { ...byCodex, workflow: more, words: "Lint it too" };
const second = { ...byCodex, workflow: withLint, words: "Do not ask me" };

type Ids = { readonly workId: string; readonly runId: string };
type Then = Effect.Effect<unknown, Effect.Error<ReturnType<Handlers["changeWorkflow"]>>>;

/** A run that was changed twice, and the page has seen both. */
const changedTwice = (place: TestPlace, then: (server: Handlers, workId: string) => Then) =>
  place.whileOpen(
    Effect.fnUntraced(function* (server) {
      const ids = yield* startWork(server);
      yield* place.runner.push(ids.runId, first);
      yield* place.runner.push(ids.runId, second);
      yield* watchUntil(server, ids.workId, ({ version }) => version === 3);
      yield* then(server, ids.workId);
      return ids;
    }),
  );

/** What the page shows once a step works that began after all the changes in the log. */
const afterAll = Effect.fnUntraced(function* (place: TestPlace, server: Handlers, ids: Ids) {
  yield* place.runner.push(ids.runId, started("build"));
  const now = yield* watchUntil(
    server,
    ids.workId,
    ({ runs }) => runs[0]?.steps[0]?.state === "working",
  );
  return { version: now.version, drawing: now.workflow, ran: now.runs[0]?.workflow };
});

/** The app is opened and the run cannot start at once. Continue reads its log from the start. */
const readAgain = Effect.fnUntraced(function* (place: TestPlace, ids: Ids) {
  const { start } = place.runs;
  Object.assign(place.runs, { start: () => Effect.fail(lost) });
  return yield* place.whileOpen(
    Effect.fnUntraced(function* (server) {
      yield* watchUntil(server, ids.workId, runStateIs("paused"));
      Object.assign(place.runs, { start });
      yield* server.continueRun({ runId: ids.runId, redo: false, note: "" });
      return yield* afterAll(place, server, ids);
    }),
  );
});

/** The number of the drawing and the words of the person, as they are saved. */
const savedIn = Effect.fnUntraced(function* (place: TestPlace) {
  const rows = yield* inDatabase(place, (sql) => sql`SELECT version, written_json FROM works`);
  const [{ version, written_json }] = yield* readRows(rows);
  return { version, words: written_json };
});
const readRows = Schema.decodeUnknownEffect(
  Schema.Tuple([Schema.Struct({ version: Schema.Int, written_json: Schema.String })]),
);

describe("a log that is read again", () => {
  it.live("does not take back what the person has put back in the drawing", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const ids = yield* changedTwice(place, (server, workId) =>
        server.changeWorkflow({ workId, basedOn: 3, workflow: more, values: {} }),
      );
      expect(yield* readAgain(place, ids)).toEqual({ version: 4, drawing: more, ran: withLint });
    }).pipe(Effect.scoped),
  );

  it.live("gives the drawing no second number, and the person no word twice", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const ids = yield* changedTwice(place, () => Effect.void);
      const before = yield* savedIn(place);
      expect(before.words).toContain("Lint it too");
      const now = yield* readAgain(place, ids);
      expect(now).toEqual({ version: 3, drawing: withLint, ran: withLint });
      expect(yield* savedIn(place)).toEqual(before);
    }).pipe(Effect.scoped),
  );
});

/** Breaks off the saving of a run in the moment that this condition names. */
const breakOff = (when: string) => (sql: SqlClient.SqlClient) =>
  sql.unsafe(
    `CREATE TRIGGER broken BEFORE UPDATE ON runs WHEN ${when}
      BEGIN SELECT RAISE(ABORT, 'The app was closed.'); END`,
  );

describe("an app that was closed in the middle of a change", () => {
  it.live.each([
    { when: "after the work has it", condition: "NEW.input_json <> OLD.input_json", version: 2 },
    { when: "while the work gets it", condition: "NEW.seen_json LIKE '%followed%'", version: 1 },
  ])("neither loses it nor counts it twice: $when", ({ condition, version }) =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const ids = yield* place.whileOpen((server) => startWork(server));
      yield* inDatabase(place, breakOff(condition));
      yield* place.runner.push(ids.runId, first);
      yield* place.whileOpen((server) =>
        watchUntil(server, ids.workId, runStateIs("paused")).pipe(Effect.asVoid),
      );
      expect((yield* savedIn(place)).version).toBe(version);
      yield* inDatabase(place, (sql) => sql`DROP TRIGGER broken`);
      const now = yield* place.whileOpen((server) => afterAll(place, server, ids));
      expect(now).toEqual({ version: 2, drawing: more, ran: more });
      expect((yield* savedIn(place)).words.split("Lint it too")).toHaveLength(2);
    }).pipe(Effect.scoped),
  );
});
