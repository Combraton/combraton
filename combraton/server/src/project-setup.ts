import { CallError, type ProjectSetup, type ProjectView } from "@combraton/drawing/views";
import { RunFolders } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";

import { broken, fromRunner, notFound, wrongInput } from "./errors.ts";
import { type FolderPlace, Projects } from "./projects.ts";
import { SetupRecord } from "./records.ts";

type PythonNames = ReturnType<typeof pythonOn>;

// The first file that is there decides. The commands do not change a file that git knows.
const prepareCommands = ({
  python,
  programs,
}: PythonNames): readonly (readonly [file: string, command: string])[] => [
  ["pnpm-lock.yaml", "pnpm install --frozen-lockfile"],
  ["package-lock.json", "npm ci"],
  ["yarn.lock", "yarn install --frozen-lockfile"],
  ["bun.lock", "bun install --frozen-lockfile"],
  ["uv.lock", "uv sync --locked"],
  ["requirements.txt", `${python} -m venv .venv && ${programs}pip install -r requirements.txt`],
  ["Cargo.toml", "cargo fetch"],
  ["go.mod", "go mod download"],
  ["Gemfile.lock", "bundle install"],
];

/** What Python is called, and where the programs of its environment are. Windows has its own names. */
export const pythonOn = (path: Path.Path) =>
  path.sep === "\\"
    ? { python: "python", programs: ".venv\\Scripts\\" }
    : { python: "python3", programs: ".venv/bin/" };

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

const openAnother = "Open the folder of your project instead.";

/** Why no run can work in a folder, and what helps. `null` when one can. */
const whyNoRun = (
  { name, kind, repository }: FolderPlace,
  state: "ready" | "notGit" | "noCommit",
  then: string,
): ProjectView["refusal"] | null => {
  // Also when it is a repository: a run would copy everything the person has.
  if (kind === "home") {
    const message = `${name} is your home folder and not one project, so a run cannot work in it.`;
    return { message, nextAction: openAnother, offer: "openFolder" };
  }
  if (state === "ready" && repository === undefined) return null;
  if (kind === "aboveProjects") {
    const message = `${name} is a place for many things and not one project, so a run cannot work in it.`;
    return { message, nextAction: openAnother, offer: "openFolder" };
  }
  if (repository !== undefined) {
    const message = `${name} has no git of its own, so a run would copy all of ${repository}, which is a git repository.`;
    return {
      message,
      nextAction: `Run “git init” in ${name} and commit your files there, then ${then}.`,
    };
  }
  if (state === "noCommit") {
    const message = `${name} has no commit yet, so a run has nothing to start from.`;
    return { message, nextAction: `Commit your files once, then ${then}.` };
  }
  if (kind === "inRepository") {
    const message = `${name} lies in a git repository that ignores it, so a run would find no files.`;
    const nextAction = "Open the folder of that repository instead.";
    return { message, nextAction, offer: "openFolder" };
  }
  const message = `${name} is not a git repository, so a run cannot get a folder of its own.`;
  return { message, nextAction: `Run “git init” in it and commit your files, then ${then}.` };
};

// It fails where there is no project at all. `then` is what to do after mending it, such as "press Run".
const lookAtFolder = Effect.fnUntraced(function* (projectId: string, then: string) {
  const folder = yield* projectFolderOf(projectId);
  const state = yield* (yield* RunFolders).inspect(folder).pipe(Effect.catch(fromRunner));
  const place = yield* (yield* Projects).placeOf(folder);
  if (place.kind === "noProject") return yield* noProject();
  return { folder, state, refusal: whyNoRun(place, state, then) };
});

/** Fails with what the person must do first when no run can get a folder in this project. */
export const folderToRunIn = Effect.fn("folderToRunIn")(function* (
  projectId: string,
  /** What to do after that, such as "press Run". */
  then: string,
) {
  const { folder, state, refusal } = yield* lookAtFolder(projectId, then);
  if (!refusal) return folder;
  return yield* new CallError({ reason: state === "ready" ? "cannotRun" : state, ...refusal });
});

const noProject = () =>
  new CallError({
    reason: "cannotRun",
    message: "This chat has no project, and a workflow needs the folder of one.",
    nextAction: openAnother,
    offer: "openFolder",
  });

/** Fails where no work may be made at all: in the place of the chats without a project. */
export const refuseWithoutProject = Effect.fn("refuseWithoutProject")(function* (
  projectId: string,
) {
  const place = yield* (yield* Projects).placeOf(yield* projectFolderOf(projectId));
  if (place.kind === "noProject") return yield* noProject();
});

const suggestedCommand = Effect.fnUntraced(function* (folder: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  for (const [file, command] of prepareCommands(pythonOn(path))) {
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

/** What the page shows and asks before the first run in a project, or why none can work there. */
export const getProject = Effect.fn("getProject")(function* ({
  projectId,
}: {
  readonly projectId: string;
}) {
  const { folder, state, refusal } = yield* lookAtFolder(projectId, "try again");
  const folders = yield* RunFolders;
  const ignoredFiles = refusal
    ? []
    : yield* folders.ignoredFiles(folder).pipe(Effect.catch(fromRunner));
  const project: ProjectView = {
    projectId,
    problem: state === "ready" ? null : state,
    ...(refusal ? { refusal } : {}),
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
      `“${outside}” is not a file inside the project.`,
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
