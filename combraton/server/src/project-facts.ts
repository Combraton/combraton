// What an agent that draws is told about a project, so that it does not have to guess a command.
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import { prepareCommandOf } from "./project-setup.ts";

const MOST_FILES = 60;
const MOST_COMMANDS = 30;
const LONGEST_LINE = 160;

const languages: readonly (readonly [file: string, language: string])[] = [
  ["tsconfig.json", "TypeScript"],
  ["package.json", "JavaScript"],
  ["pyproject.toml", "Python"],
  ["requirements.txt", "Python"],
  ["setup.py", "Python"],
  ["Cargo.toml", "Rust"],
  ["go.mod", "Go"],
  ["Gemfile", "Ruby"],
  ["Package.swift", "Swift"],
  ["pom.xml", "Java"],
  ["gradlew", "Java or Kotlin"],
  ["composer.json", "PHP"],
];

// The first lock file that is there says which program runs the scripts.
const scriptRunners: readonly (readonly [file: string, runner: string])[] = [
  ["pnpm-lock.yaml", "pnpm"],
  ["yarn.lock", "yarn"],
  ["bun.lock", "bun"],
];

/** The files at the top of a project, and how to read one of them. A missing one is an empty text. */
interface Top {
  readonly files: ReadonlySet<string>;
  readonly read: (name: string) => Effect.Effect<string>;
}

const Package = Schema.fromJsonString(
  Schema.Struct({ scripts: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)) }),
);
const readPackage = Schema.decodeUnknownEffect(Package);

const scriptCommands = Effect.fnUntraced(function* ({ files, read }: Top) {
  if (!files.has("package.json")) return [];
  const { scripts = {} } = yield* readPackage(yield* read("package.json")).pipe(
    Effect.orElseSucceed(() => ({ scripts: {} })),
  );
  const runner = scriptRunners.find(([file]) => files.has(file))?.[1] ?? "npm";
  return Object.entries(scripts).flatMap(([name, script]) => {
    // What `npm init` writes. It only says that there is no test.
    if (typeof script !== "string" || script.includes("no test specified")) return [];
    return [`${runner} run ${name} (runs: ${script})`];
  });
});

const pythonTests = Effect.fnUntraced(function* ({ files, read }: Top, prepare: string | null) {
  const places = ["pyproject.toml", "requirements.txt", "requirements-dev.txt", "setup.cfg"];
  const texts = yield* Effect.forEach(
    places.filter((name) => files.has(name)),
    read,
  );
  const hasPytest =
    files.has("pytest.ini") ||
    files.has("conftest.py") ||
    texts.some((text) => text.includes("pytest"));
  if (!hasPytest) return [];
  if (prepare?.startsWith("uv ")) return ["uv run pytest"];
  const python = prepare?.includes(".venv/bin/") ? ".venv/bin/python" : "python3";
  return [`${python} -m pytest`];
});

const makeTargets = ({ files, read }: Top) =>
  files.has("Makefile")
    ? Effect.map(read("Makefile"), (text) =>
        [...text.matchAll(/^([a-zA-Z0-9][\w-]{0,40}):(?!=)/gm)].map(([, name]) => `make ${name}`),
      )
    : Effect.succeed([]);

// These programs find the tests by themselves.
const knownTests: readonly (readonly [file: string, command: string])[] = [
  ["Cargo.toml", "cargo test"],
  ["go.mod", "go test ./..."],
  ["Package.swift", "swift test"],
  ["pom.xml", "mvn test"],
  ["gradlew", "./gradlew test"],
];

const topOf = Effect.fnUntraced(function* (folder: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const names = (yield* fs.readDirectory(folder)).filter((name) => name !== ".git").toSorted();
  const shown = yield* Effect.forEach(names.slice(0, MOST_FILES), (name) =>
    fs.stat(path.join(folder, name)).pipe(
      Effect.map(({ type }) => (type === "Directory" ? `${name}/` : name)),
      Effect.orElseSucceed(() => name),
    ),
  );
  const read = (name: string) =>
    fs.readFileString(path.join(folder, name)).pipe(Effect.orElseSucceed(() => ""));
  const more = names.length - shown.length;
  const top: Top = { files: new Set(names), read };
  return { top, line: [...shown, ...(more > 0 ? [`and ${more} more`] : [])].join(", ") };
});

const cut = (line: string) =>
  line.length > LONGEST_LINE ? `${line.slice(0, LONGEST_LINE - 1)}…` : line;

/** Short facts about a project: its files at the top, its language, and the commands that are there. */
export const projectFacts = Effect.fn("projectFacts")(
  function* (projectId: string, folder: string) {
    const { top, line } = yield* topOf(folder);
    const prepare = yield* prepareCommandOf(projectId, folder);
    const commands = [
      ...(yield* scriptCommands(top)),
      ...(yield* pythonTests(top, prepare)),
      ...knownTests.filter(([file]) => top.files.has(file)).map(([, command]) => command),
      ...(yield* makeTargets(top)),
    ].slice(0, MOST_COMMANDS);
    const language = languages.find(([file]) => top.files.has(file))?.[1];
    return [
      `Files at the top: ${line === "" ? "none, it is empty" : line}`,
      ...(language === undefined ? [] : [`Language: ${language}`]),
      ...(prepare === null ? [] : [`Done already before the first step: ${cut(prepare)}`]),
      ...(commands.length === 0
        ? ["No command that runs tests was found at the top of the project."]
        : ["Commands that are there:", ...commands.map((command) => `- ${cut(command)}`)]),
    ].join("\n");
  },
  // An agent can look for itself, so a folder that cannot be read is no reason not to draw.
  Effect.catch((cause) =>
    Effect.logWarning("The facts about a project cannot be read", { cause }).pipe(Effect.as("")),
  ),
);
