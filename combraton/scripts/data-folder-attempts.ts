// oxlint-disable effecttsgo/node-builtin-import -- A plain script's list, with no Effect runtime.
import * as NodePath from "node:path";

/** What we answer when a path leads into T3 Code's folder. */
export const REFUSED = /inside the \.t3 folder/;

/** One way to point the built app at T3 Code's folder. It has to say no and change nothing. */
export interface Attempt {
  readonly name: string;
  readonly args: ReadonlyArray<string>;
  /** Environment settings on top of the person's usual ones. */
  readonly settings?: Readonly<Record<string, string>>;
  /** A script of the repository to run instead of the built app. */
  readonly script?: string;
}

const databaseScript = NodePath.join(
  import.meta.dirname,
  "../../apps/server/scripts/migrate-dev-db.ts",
);

/** The places a test made: T3 Code's folder, ours, a project and a hard link to T3's database. */
export interface Places {
  readonly theirs: string;
  readonly ours: string;
  readonly work: string;
  readonly hardLink: string;
}

/**
 * The data folder, the service launcher, the trace file, the ssh helper and the database script,
 * each pointed at T3 Code's data. Other ways are covered by unit tests only.
 */
export function attemptsOn({ theirs, ours, work, hardLink }: Places): Attempt[] {
  const database = NodePath.join(theirs, "userdata", "statev2.sqlite");
  const trace = { COMBRATON_TRACE_FILE: NodePath.join(theirs, "userdata", "trace.ndjson") };
  const launcher = "__service-launcher";
  return [
    {
      name: "the data folder setting",
      args: ["project", "add", work],
      settings: { COMBRATON_HOME: theirs },
    },
    { name: "the data folder flag", args: ["project", "add", work, "--base-dir", theirs] },
    { name: "the service launcher's folder flag", args: [launcher, "--base-dir", theirs] },
    {
      name: "the service launcher's folder setting",
      args: [launcher],
      settings: { COMBRATON_HOME: theirs },
    },
    {
      name: "the service launcher's log file",
      args: [launcher, "--base-dir", ours, "--log-file", NodePath.join(theirs, "launcher.log")],
    },
    { name: "the trace file, for writing", args: ["project", "add", work], settings: trace },
    { name: "the trace file, for reading", args: ["trace", "summary"], settings: trace },
    { name: "the ssh helper's folder", args: ["__ssh-helper", "home-owned", theirs] },
    {
      name: "the ssh helper's port file",
      args: ["__ssh-helper", "pick-port", database, "49000", "5"],
    },
    {
      name: "the database script",
      args: ["--drop-resumable", database],
      script: databaseScript,
    },
    {
      name: "the database script through a hard link",
      args: ["--drop-resumable", hardLink],
      script: databaseScript,
    },
  ];
}
