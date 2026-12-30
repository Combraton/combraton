import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

// Columns that end in _json hold a value of the drawing package as JSON.
const workAndRuns = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE works (
      work_id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      goal TEXT NOT NULL,
      title TEXT NOT NULL,
      origin_json TEXT NOT NULL,
      drawing_state TEXT NOT NULL,
      started_from_chat TEXT,
      started_from_step TEXT,
      workflow_json TEXT,
      values_json TEXT NOT NULL,
      sent_back INTEGER NOT NULL,
      last_change TEXT,
      archived INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `;
  // One work can have many runs of the same path: each edited drawing runs anew.
  yield* sql`
    CREATE TABLE runs (
      run_id TEXT PRIMARY KEY,
      work_id TEXT NOT NULL REFERENCES works (work_id) ON DELETE CASCADE,
      path TEXT NOT NULL,
      branched_from_json TEXT,
      input_json TEXT NOT NULL,
      started_at TEXT NOT NULL,
      ended_at TEXT,
      merged_at TEXT
    )
  `;
});

const projectsAndTemplates = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE project_setups (
      project_id TEXT PRIMARY KEY,
      prepare_command TEXT,
      copy_files_json TEXT NOT NULL
    )
  `;
  yield* sql`
    CREATE TABLE drawing_rules (
      project_id TEXT PRIMARY KEY,
      text TEXT NOT NULL
    )
  `;
  // Only the person's own templates. A project's are files, and the built in ones are code.
  yield* sql`
    CREATE TABLE templates (
      template_id TEXT PRIMARY KEY,
      workflow_json TEXT NOT NULL,
      saved_at TEXT NOT NULL
    )
  `;
});

const progressOfRuns = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE runs ADD COLUMN folder TEXT`;
  yield* sql`ALTER TABLE runs ADD COLUMN trouble_json TEXT`;
  // The view after event number `events_seen`, so that a restart shows the same as before.
  yield* sql`ALTER TABLE runs ADD COLUMN view_json TEXT`;
  yield* sql`ALTER TABLE runs ADD COLUMN events_seen INTEGER NOT NULL DEFAULT 0`;
  yield* sql`ALTER TABLE runs ADD COLUMN receipt_json TEXT`;
  yield* sql`CREATE INDEX runs_of_work ON runs (work_id, started_at)`;
});

const drawingsByAgents = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE works ADD COLUMN by_agent_json TEXT`;
});

const versionsOfDrawings = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  // It goes up whenever the drawing or an answer in it is different.
  yield* sql`ALTER TABLE works ADD COLUMN version INTEGER NOT NULL DEFAULT 1`;
});

const chatsOfWork = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  // Every chat that was started for a work. Its runs and drawings keep only the latest ones.
  yield* sql`
    CREATE TABLE work_chats (
      work_id TEXT NOT NULL REFERENCES works (work_id) ON DELETE CASCADE,
      chat_id TEXT NOT NULL,
      PRIMARY KEY (work_id, chat_id)
    )
  `;
  // The chats of runs from before are in the runner's events. A new database has no such table yet.
  const events = yield* sql`SELECT 1 FROM sqlite_schema WHERE name = 'run_events'`;
  if (events.length === 0) return;
  yield* sql`
    INSERT OR IGNORE INTO work_chats (work_id, chat_id)
    SELECT runs.work_id, json_extract(run_events.event, '$.chatId')
    FROM run_events JOIN runs USING (run_id)
    WHERE json_extract(run_events.event, '$.type') IN ('stepStarted', 'agentRestarted')
      AND json_extract(run_events.event, '$.chatId') IS NOT NULL
    ORDER BY runs.started_at, run_events.number
  `;
});

const whatWasSeen = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    ALTER TABLE runs ADD COLUMN seen_json TEXT NOT NULL
    DEFAULT '{"now":null,"chatAsText":[],"merging":false,"merged":null}'
  `;
  // They say what is proved without knowing whether the files changed since, so they are made again.
  yield* sql`UPDATE runs SET receipt_json = NULL WHERE merged_at IS NULL`;
});

const oldFolders = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE runs ADD COLUMN folder_removed TEXT`;
  // In a table of its own, because it can be long and only a look at both paths or a step reads it.
  yield* sql`
    CREATE TABLE kept_changes (
      run_id TEXT PRIMARY KEY REFERENCES runs (run_id) ON DELETE CASCADE,
      changes_json TEXT NOT NULL
    )
  `;
});

const wordsBeforeRuns = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  // What the person wrote for a work. It stays NULL where nobody can tell, as in all work from before.
  yield* sql`ALTER TABLE works ADD COLUMN written_json TEXT`;
});

const newGoals = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE works ADD COLUMN replaces_json TEXT`;
  yield* sql`ALTER TABLE works ADD COLUMN changed_by_hand INTEGER NOT NULL DEFAULT 0`;
  // An agent's first drawing has the number 2. Whether a later one was an edit, nobody kept.
  yield* sql`UPDATE works SET changed_by_hand = 1 WHERE version > 2`;
});

const chatsAboutWorkflows = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  // Not in `work_chats`: what the person writes there is told to no step.
  yield* sql`ALTER TABLE works ADD COLUMN workflow_chat_json TEXT`;
});

const proposedChanges = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE proposals (
      proposal_id TEXT PRIMARY KEY,
      work_id TEXT NOT NULL REFERENCES works (work_id) ON DELETE CASCADE,
      run_id TEXT,
      last_run_id TEXT,
      agent TEXT NOT NULL,
      before_json TEXT NOT NULL,
      workflow_json TEXT NOT NULL,
      why TEXT NOT NULL,
      asked TEXT,
      made_at TEXT NOT NULL,
      state TEXT NOT NULL,
      decided_at TEXT,
      changes_json TEXT NOT NULL,
      commands INTEGER NOT NULL,
      sent_json TEXT,
      done_json TEXT
    )
  `;
  yield* sql`CREATE INDEX proposals_of_work ON proposals (work_id)`;
  // The person decides about one at a time.
  yield* sql`CREATE UNIQUE INDEX open_proposal ON proposals (work_id) WHERE state = 'open'`;
});

const schedules = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE schedules (
      work_id TEXT PRIMARY KEY REFERENCES works (work_id) ON DELETE CASCADE,
      times_json TEXT NOT NULL,
      minutes INTEGER NOT NULL,
      agreed_json TEXT NOT NULL,
      workflow_json TEXT NOT NULL,
      from_chat_json TEXT,
      agreed_at TEXT NOT NULL,
      first_at TEXT,
      paused_json TEXT,
      handled_until TEXT NOT NULL,
      zone TEXT NOT NULL
    )
  `;
  // One row for a due time, so that no two starts can ever use the same one.
  yield* sql`
    CREATE TABLE schedule_times (
      work_id TEXT NOT NULL REFERENCES schedules (work_id) ON DELETE CASCADE,
      due_at TEXT NOT NULL,
      state TEXT NOT NULL,
      text TEXT NOT NULL,
      count INTEGER NOT NULL,
      since_at TEXT NOT NULL,
      run_id TEXT,
      PRIMARY KEY (work_id, due_at)
    )
  `;
  // Beside the schedules, because a run keeps its limit when its schedule is removed.
  yield* sql`
    CREATE TABLE run_limits (
      run_id TEXT PRIMARY KEY REFERENCES runs (run_id) ON DELETE CASCADE,
      minutes INTEGER NOT NULL,
      worked_ms INTEGER NOT NULL
    )
  `;
});

const whenChanged = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  // For everything from before they stay NULL: nobody kept it.
  yield* sql`ALTER TABLE works ADD COLUMN last_changed_json TEXT`;
  yield* sql`ALTER TABLE works ADD COLUMN changed_by_hand_at TEXT`;
  yield* sql`ALTER TABLE proposals ADD COLUMN taken_back_json TEXT`;
});

const goalsOfProposals = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE proposals ADD COLUMN goal TEXT`;
});

/** The tables of the server, in the order they came. Never change one that was released: add one. */
export const migrations = {
  "0001_work_and_runs": workAndRuns,
  "0002_projects_and_templates": projectsAndTemplates,
  "0003_progress_of_runs": progressOfRuns,
  "0004_drawings_by_agents": drawingsByAgents,
  "0005_versions_of_drawings": versionsOfDrawings,
  "0006_chats_of_work": chatsOfWork,
  "0007_what_was_seen": whatWasSeen,
  "0008_old_folders": oldFolders,
  "0009_words_before_runs": wordsBeforeRuns,
  "0010_new_goals": newGoals,
  "0011_chats_about_workflows": chatsAboutWorkflows,
  "0012_schedules": schedules,
  "0013_proposals": proposedChanges,
  "0014_when_changed": whenChanged,
  "0015_goals_of_proposals": goalsOfProposals,
};
