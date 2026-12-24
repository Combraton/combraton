import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

const memories = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  // A dropped memory keeps its row, so that saving the same note again does not bring it back.
  yield* sql`
    CREATE TABLE memories (
      memory_id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      text TEXT NOT NULL,
      author TEXT NOT NULL,
      confirmed INTEGER NOT NULL,
      work_id TEXT,
      run_id TEXT,
      step_id TEXT,
      chat_id TEXT,
      saved_at TEXT NOT NULL,
      dropped_at TEXT
    )
  `;
  yield* sql`CREATE INDEX memories_of_project ON memories (project_id)`;
  yield* sql`
    CREATE TABLE memory_files (
      memory_id TEXT NOT NULL REFERENCES memories (memory_id) ON DELETE CASCADE,
      path TEXT NOT NULL,
      hash TEXT NOT NULL,
      PRIMARY KEY (memory_id, path)
    )
  `;
});

const whoUsedThem = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE memory_uses (
      memory_id TEXT NOT NULL REFERENCES memories (memory_id) ON DELETE CASCADE,
      how TEXT NOT NULL,
      agent TEXT NOT NULL,
      work_id TEXT,
      run_id TEXT,
      step_id TEXT,
      round INTEGER,
      chat_id TEXT,
      at TEXT NOT NULL
    )
  `;
  // An event that is read again must not count twice. SQLite takes two NULLs for different values.
  yield* sql`
    CREATE UNIQUE INDEX same_use ON memory_uses (
      memory_id, how, agent, coalesce(work_id, ''), coalesce(run_id, ''),
      coalesce(step_id, ''), coalesce(round, -1), coalesce(chat_id, '')
    )
  `;
  // Word for word, so it stays true when a memory is changed or dropped later.
  yield* sql`
    CREATE TABLE memory_given (
      run_id TEXT NOT NULL,
      step_id TEXT NOT NULL,
      round INTEGER NOT NULL,
      project_id TEXT NOT NULL,
      pack_json TEXT NOT NULL,
      at TEXT NOT NULL,
      PRIMARY KEY (project_id, run_id, step_id, round)
    )
  `;
});

const search = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  // "é" is found as "e", and English words by their stem. "M*" keeps the vowel signs of Hindi inside
  // their word. `wordsOf` cuts the words before, so languages without spaces work too.
  yield* sql`
    CREATE VIRTUAL TABLE memory_words USING fts5 (
      memory_id UNINDEXED,
      words,
      tokenize = "porter unicode61 remove_diacritics 2 categories 'L* N* Co M*'"
    )
  `;
  yield* sql`CREATE INDEX memory_files_by_path ON memory_files (path)`;
});

const turnedOff = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`CREATE TABLE memory_turned_off (project_id TEXT PRIMARY KEY)`;
});

const replaced = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  // The note with the person's own words that took the place of this one.
  yield* sql`ALTER TABLE memories ADD COLUMN replaced_by TEXT`;
});

const quotes = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  // The person's own words behind a note of an agent. `NULL` for every note that has none.
  yield* sql`ALTER TABLE memories ADD COLUMN quote TEXT`;
  // Quotes of notes that the person dropped or changed. No note of the project gets them again.
  yield* sql`
    CREATE TABLE memory_words_taken_back (
      project_id TEXT NOT NULL,
      quote TEXT NOT NULL,
      PRIMARY KEY (project_id, quote)
    )
  `;
});

/** The tables of memory, in the order they came. Never change one that was released: add one. */
export const migrations = {
  "0001_memories": memories,
  "0002_who_used_them": whoUsedThem,
  "0003_search": search,
  "0004_turned_off": turnedOff,
  "0005_replaced": replaced,
  "0006_quotes": quotes,
};
