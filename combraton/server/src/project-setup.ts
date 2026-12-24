import { CallError, type ProjectSetup, type ProjectView } from "@combraton/drawing/views";
import { RunFolders } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";

import { broken, fromRunner, notFound, wrongInput } from "./errors.ts";
import { oldFoldersOf } from "./old-folders.ts";
import { Projects } from "./projects.ts";
import { SetupRecord } from "./records.ts";

// The first file that is there decides. The commands do not change a file that git knows.
const prepareCommands: readonly (readonly [file: string, command: string])[] = [
  ["pnpm-lock.yaml", "pnpm install --frozen-lockfile"],
  ["package-lock.json", "npm ci"],
  ["yarn.lock", "yarn install --frozen-lockfile"],
  ["bun.lock", "bun install --frozen-lockfile"],
  ["uv.lock", "uv sync --locked"],
  ["requirements.txt", "python3 -m venv .venv && .venv/bin/pip install -r requirements.txt"],
  ["Cargo.toml", "cargo fetch"],
  ["go.mod", "go mod download"],
  ["Gemfile.lock", "bundle install"],
];

const readSetup = Schema.decodeUnknownEffect(SetupRecord);
const writeSetup = Schema.encodeEffect(SetupRecord);
const cannotRead = broken("Combraton could not read what it knows about this project.");
const cannotSave = broken("Combraton could not save your answer.");

/** The person's own folder of a project. It fails when there is no such project. */
export const projectFolderOf = Effect.fn("projectFolderOf")(function* (projectId: string) {
  const projects = yield* Projects;
  return (yield* projects.folderOf(projectId)) ?? (yield* notFound("project"));
});

/** What the person answered about new folders, or `null` as long as nobody asked them. */
export const savedSetup = Effect.fn("savedSetup")(function* (projectId: string) {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql`SELECT * FROM project_setups WHERE project_id = ${projectId}`;
  if (row === undefined) return null;
  const { prepareCommand, copyFiles } = yield* readSetup(row);
  const setup: ProjectSetup = { prepareCommand, copyFiles };
  return setup;
}, Effect.catch(cannotRead));

/** Fails with what the person must do first when no run can get a folder in this project. */
export const folderToRunIn = Effect.fn("folderToRunIn")(function* (
  projectId: string,
  /** What to do after that, such as "press Run". */
  then: string,
) {
  const folder = yield* projectFolderOf(projectId);
  const state = yield* (yield* RunFolders).inspect(folder).pipe(Effect.catch(fromRunner));
  if (state === "notGit") {
    return yield* new CallError({
      reason: "notGit",
      message: "This project is not a git repository, so a run cannot get a folder of its own.",
      nextAction: `Run "git init" in the project and commit your files, then ${then}.`,
    });
  }
  if (state === "noCommit") {
    return yield* new CallError({
      reason: "noCommit",
      message: "This project has no commit yet, so a run has nothing to start from.",
      nextAction: `Commit your files once, then ${then}.`,
    });
  }
  return folder;
});

const suggestedCommand = Effect.fnUntraced(function* (folder: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  for (const [file, command] of prepareCommands) {
    if (yield* fs.exists(path.join(folder, file))) return command;
  }
  return null;
}, Effect.catch(cannotRead));

/** What gets a new folder ready: the person's answer, or as long as there is none, our suggestion. */
export const prepareCommandOf = Effect.fnUntraced(function* (projectId: string, folder: string) {
  const setup = yield* savedSetup(projectId);
  return setup === null ? yield* suggestedCommand(folder) : setup.prepareCommand;
});

/** The person's own text for every agent that draws in this project. */
export const drawingRules = Effect.fn("drawingRules")(function* (projectId: string) {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<{ readonly text: string }>`
    SELECT text FROM drawing_rules WHERE project_id = ${projectId}
  `;
  return row?.text ?? "";
}, Effect.catch(cannotRead));

const nothingKnown = {
  problem: null,
  setup: null,
  suggestion: { prepareCommand: null, ignoredFiles: [] },
  drawingRules: "",
};

/** What the page shows and asks before the first run in a project. */
export const getProject = Effect.fn("getProject")(function* (input: {
  readonly projectId: string;
  readonly withOldFolders?: boolean;
}) {
  const { projectId } = input;
  // Also for a project that is no longer in the app: its old runs still take their place on the disk.
  if (input.withOldFolders) {
    return { projectId, ...nothingKnown, oldFolders: yield* oldFoldersOf(projectId) };
  }
  const folders = yield* RunFolders;
  const folder = yield* projectFolderOf(projectId);
  const state = yield* folders.inspect(folder).pipe(Effect.catch(fromRunner));
  // Only git knows which files are ignored.
  const ignoredFiles =
    state === "notGit" ? [] : yield* folders.ignoredFiles(folder).pipe(Effect.catch(fromRunner));
  const project: ProjectView = {
    projectId,
    problem: state === "ready" ? null : state,
    setup: yield* savedSetup(projectId),
    suggestion: { prepareCommand: yield* suggestedCommand(folder), ignoredFiles },
    drawingRules: yield* drawingRules(projectId),
  };
  return project;
});

/** Remembers the person's answer for every later run. It copies nothing by itself. */
export const saveProjectSetup = Effect.fn("saveProjectSetup")(function* (input: {
  readonly projectId: string;
  readonly setup: ProjectSetup;
}) {
  const sql = yield* SqlClient.SqlClient;
  const path = yield* Path.Path;
  const { projectId, setup } = input;
  yield* projectFolderOf(projectId);
  const outside = setup.copyFiles.find(
    (file) =>
      file.trim() === "" ||
      path.isAbsolute(file) ||
      path.normalize(file).split(path.sep).includes(".."),
  );
  if (outside !== undefined) {
    return yield* wrongInput(
      `"${outside}" is not a file inside the project.`,
      "Pick files from the list only.",
    );
  }
  const row = yield* writeSetup({
    projectId,
    prepareCommand: setup.prepareCommand?.trim() || null,
    copyFiles: [...new Set(setup.copyFiles)],
  }).pipe(Effect.catch(cannotSave));
  yield* sql`
    INSERT INTO project_setups ${sql.insert(row)}
    ON CONFLICT (project_id) DO UPDATE SET ${sql.update(row)}
  `.pipe(Effect.catch(cannotSave));
  return {};
});
