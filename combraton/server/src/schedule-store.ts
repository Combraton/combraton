// Reads and saves schedules, their due times, and how long the runs that they started have worked.
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";

import { broken } from "./errors.ts";
import { LimitedRun, ScheduleRecord, TimeRecord } from "./schedule-records.ts";

const readSchedule = Schema.decodeUnknownEffect(ScheduleRecord);
const writeSchedule = Schema.encodeEffect(ScheduleRecord);
const readTimes = Schema.decodeUnknownEffect(Schema.Array(TimeRecord));
const writeTime = Schema.encodeEffect(TimeRecord);
const readLimited = Schema.decodeUnknownEffect(Schema.Array(LimitedRun));

const cannotRead = broken("Combraton could not read its own schedules.");
const cannotSave = broken("Combraton could not save its own schedules.");

/** The schedule of a work, or `null` when it has none. */
export const scheduleOf = Effect.fn("scheduleOf")(function* (workId: string) {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql`SELECT * FROM schedules WHERE work_id = ${workId}`;
  return row === undefined ? null : yield* readSchedule(row);
}, Effect.catch(cannotRead));

/**
 * The works that have a schedule, each with a text that is another one when the schedule, the drawing or
 * the setup of the project is. It decodes nothing: one row that cannot be read must not stop the others.
 */
export const scheduleMarks = Effect.fn("scheduleMarks")(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ readonly work_id: string }>`
    SELECT work_id, times_json, agreed_at, paused_json, handled_until, schedules.zone,
      works.version, works.archived, prepare_command, copy_files_json
    FROM schedules JOIN works USING (work_id) LEFT JOIN project_setups USING (project_id)
  `;
  return new Map(rows.map((row) => [row.work_id, JSON.stringify(row)]));
}, Effect.catch(cannotRead));

/** Saves the schedule of a work in the place of the one it had. */
export const saveRecord = Effect.fn("saveRecord")(function* (record: ScheduleRecord) {
  const sql = yield* SqlClient.SqlClient;
  const row = yield* writeSchedule(record);
  yield* sql`
    INSERT INTO schedules ${sql.insert(row)}
    ON CONFLICT (work_id) DO UPDATE SET ${sql.update(row, ["work_id"])}
  `;
}, Effect.catch(cannotSave));

/** Removes the schedule of a work with its due times. Its runs stay. */
export const removeRecord = Effect.fn("removeRecord")(function* (workId: string) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`DELETE FROM schedules WHERE work_id = ${workId}`;
}, Effect.catch(cannotSave));

/** Saves what became of a due time. It gives `false` when that was said before: each is used once. */
export const noteTime = Effect.fn("noteTime")(function* (time: TimeRecord) {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql`
    INSERT INTO schedule_times ${sql.insert(yield* writeTime(time))}
    ON CONFLICT (work_id, due_at) DO NOTHING RETURNING due_at
  `;
  return rows.length > 0;
}, Effect.catch(cannotSave));

/** The due times of a work that are over, the newest first. */
export const timesOf = Effect.fn("timesOf")(function* (workId: string, most: number) {
  const sql = yield* SqlClient.SqlClient;
  return yield* sql`
    SELECT * FROM schedule_times WHERE work_id = ${workId} ORDER BY due_at DESC LIMIT ${most}
  `.pipe(Effect.flatMap(readTimes));
}, Effect.catch(cannotRead));

/** The due time that started one of these runs, or nothing when a person started them. */
export const startOf = Effect.fn("startOf")(function* (workId: string, runIds: readonly string[]) {
  if (runIds.length === 0) return [];
  const sql = yield* SqlClient.SqlClient;
  return yield* sql`
    SELECT * FROM schedule_times
    WHERE work_id = ${workId} AND state = 'started' AND ${sql.in("run_id", runIds)}
    ORDER BY due_at DESC LIMIT 1
  `.pipe(Effect.flatMap(readTimes));
}, Effect.catch(cannotRead));

/** How many due times were left out because these runs were open. */
export const skippedBecauseOf = Effect.fn("skippedBecauseOf")(function* (
  workId: string,
  runIds: readonly string[],
) {
  if (runIds.length === 0) return 0;
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<{ readonly skipped: number }>`
    SELECT count(*) AS skipped FROM schedule_times
    WHERE work_id = ${workId} AND state = 'skipped' AND ${sql.in("run_id", runIds)}
  `;
  return row?.skipped ?? 0;
}, Effect.catch(cannotRead));

/**
 * After the clock was put back: what was said of times that are still to come is not true any more. It
 * gives the first of them, or `null`.
 */
export const forgetComing = Effect.fn("forgetComing")(function* (workId: string, now: string) {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ readonly since_at: string }>`
    DELETE FROM schedule_times
    WHERE work_id = ${workId} AND state = 'missed' AND due_at > ${now} RETURNING since_at
  `;
  return rows.map((row) => row.since_at).toSorted()[0] ?? null;
}, Effect.catch(cannotSave));

/** From now on this run is ended after so many minutes of work. */
export const limitRun = Effect.fn("limitRun")(function* (runId: string, minutes: number) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`INSERT INTO run_limits ${sql.insert({ run_id: runId, minutes, worked_ms: 0 })}`;
}, Effect.catch(cannotSave));

/** Every open run with a limit. */
export const limitedRuns = Effect.fn("limitedRuns")(function* () {
  const sql = yield* SqlClient.SqlClient;
  return yield* sql`
    SELECT run_limits.* FROM run_limits JOIN runs USING (run_id) WHERE runs.ended_at IS NULL
  `.pipe(Effect.flatMap(readLimited));
}, Effect.catch(cannotRead));

/** Counts more work of such a run. It gives all of it so far. */
export const addWorked = Effect.fn("addWorked")(function* (runId: string, ms: number) {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<{ readonly worked_ms: number }>`
    UPDATE run_limits SET worked_ms = worked_ms + ${ms} WHERE run_id = ${runId} RETURNING worked_ms
  `;
  return row?.worked_ms ?? 0;
}, Effect.catch(cannotSave));
