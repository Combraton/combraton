// Runs that a version saved before it named the files around a command. Nobody can say of them now
// whether the files changed, so the card, the row and the receipt may not say it either.
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";

import { layerFromPath } from "./database.ts";
import {
  agentStep,
  checkStep,
  isOver,
  isPaused,
  makePlace,
  onThisComputer,
  type OpenApp,
  startWork,
  writes,
} from "./drawingPathsTestkit.ts";

const slow = 60_000;
const steps = [agentStep("build"), checkStep("tests", "a.txt", ["build"])];
const agents = { "The build": writes("a.txt", () => "good\n") };
const unknown = "“The tests” passed, but nobody knows whether the files changed since.";

/** Makes the database one of the version before: no names in the events, and none of our steps since. */
const makeOld = (data: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`UPDATE run_events SET event = json_remove(event, '$.files')`;
    yield* sql`ALTER TABLE runs DROP COLUMN seen_json`;
    yield* sql`ALTER TABLE runs DROP COLUMN folder_removed`;
    yield* sql`DROP TABLE kept_changes`;
    yield* sql`ALTER TABLE works DROP COLUMN written_json`;
    yield* sql`ALTER TABLE works DROP COLUMN replaces_json`;
    yield* sql`ALTER TABLE works DROP COLUMN changed_by_hand`;
    yield* sql`ALTER TABLE works DROP COLUMN workflow_chat_json`;
    yield* sql`DROP TABLE schedule_times`;
    yield* sql`DROP TABLE schedules`;
    yield* sql`DROP TABLE run_limits`;
    yield* sql`DROP TABLE proposals`;
    yield* sql`ALTER TABLE works DROP COLUMN last_changed_json`;
    yield* sql`ALTER TABLE works DROP COLUMN changed_by_hand_at`;
    const names = [
      "what_was_seen",
      "old_folders",
      "words_before_runs",
      "new_goals",
      "chats_about_workflows",
      "schedules",
      "proposals",
      "when_changed",
      "goals_of_proposals",
    ];
    yield* sql`DELETE FROM combraton_server_migrations WHERE name IN ${sql.in(names)}`;
    // A step that comes later has to be taken back here too, or the older ones do not run again.
    const [last] =
      yield* sql`SELECT name FROM combraton_server_migrations ORDER BY migration_id DESC`;
    expect(last).toEqual({ name: "chats_of_work" });
  }).pipe(Effect.provide(layerFromPath(`${data}/combraton.sqlite`), { local: true }));

const rowOf = ({ server }: OpenApp, workId: string) =>
  server.watchAllWork({}).pipe(
    Stream.runHead,
    Effect.flatMap(Effect.fromOption),
    Effect.map((update) => JSON.stringify(update)),
    Effect.tap((text) => Effect.sync(() => expect(text).toContain(workId))),
  );

describe("a run from before", () => {
  it.live(
    "that is over says the same on its card, in its row and in its receipt, also at a later start",
    () =>
      Effect.gen(function* () {
        const { data, open } = yield* makePlace(agents);
        const { workId, runId } = yield* open((app) =>
          Effect.gen(function* () {
            const ids = yield* startWork(app, steps);
            const run = yield* app.until(ids.workId, "first", isOver);
            expect(run.now).toBe("Finished. “The tests” passed.");
            return ids;
          }),
        );
        yield* makeOld(data);
        const card = {
          now: "Finished. No command checked the last change.",
          steps: [
            {},
            { proved: false, line: "Passed, but nobody knows whether the files changed since." },
          ],
        };
        // Nobody opens the receipt at the first start, as when the app is ended right after it.
        for (const looks of [false, true]) {
          yield* open((app) =>
            Effect.gen(function* () {
              // The cards of the steps and the sentence above them come one after the other.
              const shown = yield* app.until(workId, "first", ({ now }) => now === card.now);
              expect(shown).toMatchObject(card);
              expect(yield* rowOf(app, workId)).toContain(card.now);
              if (!looks) return;
              const receipt = yield* app.server.receipt({ runId });
              expect(receipt).toMatchObject({ proved: [], notProved: [unknown] });
              expect(yield* app.until(workId, "first", isOver)).toEqual(shown);
            }),
          );
        }
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "that is paused has no green card either",
    () =>
      Effect.gen(function* () {
        const { data, open } = yield* makePlace(agents);
        const more = [...steps, checkStep("last", "never there.txt", ["tests"])];
        const { workId, runId } = yield* open((app) =>
          Effect.gen(function* () {
            const ids = yield* startWork(app, more);
            const run = yield* app.until(ids.workId, "first", isPaused);
            expect(run.steps[1]?.proved).toBe(true);
            return ids;
          }),
        );
        yield* makeOld(data);
        yield* open((app) =>
          Effect.gen(function* () {
            yield* app.until(workId, "first", (run) => isPaused(run) && !run.steps[1]?.proved);
            const { notProved } = yield* app.server.toMerge({ runId });
            expect(notProved).toContain(unknown);
          }),
        );
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "that was merged keeps what it said then",
    () =>
      Effect.gen(function* () {
        const { data, open } = yield* makePlace(agents);
        const said = yield* open((app) =>
          Effect.gen(function* () {
            const { workId, runId } = yield* startWork(app, steps);
            yield* app.until(workId, "first", isOver);
            const { state } = yield* app.server.toMerge({ runId });
            yield* app.server.merge({ runId, seen: state });
            // The sign that files changed is for the open page alone, and never saved.
            const { filesNews: _, ...card } = yield* app.until(
              workId,
              "first",
              ({ mergedAt }) => mergedAt !== null,
            );
            return { workId, runId, card, receipt: yield* app.server.receipt({ runId }) };
          }),
        );
        yield* makeOld(data);
        yield* open((app) =>
          Effect.gen(function* () {
            expect(yield* app.server.receipt({ runId: said.runId })).toEqual(said.receipt);
            expect(yield* app.until(said.workId, "first", isOver)).toEqual(said.card);
          }),
        );
      }).pipe(onThisComputer),
    slow,
  );
});
