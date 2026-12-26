// What an agent that draws is told about a project, so that it does not have to guess a command.
import { replaceUnseen } from "@combraton/drawing";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import { readProjectFile } from "./project-file.ts";
import { prepareCommandOf, pythonOn } from "./project-setup.ts";

const MOST_FILES = 60;
const MOST_COMMANDS = 30;
const LONGEST_LINE = 160;
const LONGEST_NAME = 60;
const LONGEST_SCRIPT = 100;
const LONGEST_FACTS = 6000;
const MORE = "There is more that is not listed here.";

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

const cut = (text: string, longest: number) =>
  text.length > longest ? `${text.slice(0, longest - 1)}…` : text;

/**
 * Words that the person did not type, in quotes and on one line. Anybody can have written them, so
 * they must not look like a part of what we say to the agent, nor tell it what no screen shows.
 */
export const quoted = (text: string, longest: number) =>
  JSON.stringify(
    replaceUnseen(cut(text, longest), { anySpace: true }, () => "?").replace(
      /[\p{Cc}\p{Zl}\p{Zp}]/gu,
      "?",
    ),
  );

// A command is shown as it is typed, so its name has only signs that mean nothing to a shell.
const plainName = /^[a-zA-Z0-9_@][\w:@./+-]{0,59}$/;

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
    if (!plainName.test(name)) return [];
    return [`${runner} run ${name} (runs: ${quoted(script, LONGEST_SCRIPT)})`];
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
  const { python, programs } = pythonOn(yield* Path.Path);
  return [`${prepare?.includes(programs) ? `${programs}python` : python} -m pytest`];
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
      Effect.map((shownName) => quoted(shownName, LONGEST_NAME)),
    ),
  );
  const read = (name: string) =>
    readProjectFile(folder, name).pipe(
      Effect.map((file) => ("text" in file ? file.text : "")),
      Effect.orElseSucceed(() => ""),
      Effect.provideService(FileSystem.FileSystem, fs),
      Effect.provideService(Path.Path, path),
    );
  const more = names.length - shown.length;
  const top: Top = { files: new Set(names), read };
  return { top, line: [...shown, ...(more > 0 ? [`and ${more} more`] : [])].join(", ") };
});

/** As many whole lines as fit. */
const cutLines = (lines: readonly string[]) => {
  const kept = [...lines];
  const isTooLong = () => [...kept, MORE].join("\n").length > LONGEST_FACTS;
  while (isTooLong()) kept.pop();
  return kept.length === lines.length ? lines.join("\n") : [...kept, MORE].join("\n");
};

/** Short facts about a project: its files at the top, its language, and the commands that are there. */
export const projectFacts = Effect.fn("projectFacts")(
  function* (projectId: string, folder: string) {
    const { top, line } = yield* topOf(folder);
    const onWindows = (yield* Path.Path).sep === "\\";
    const prepare = yield* prepareCommandOf(projectId, folder);
    const commands = [
      ...(yield* scriptCommands(top)),
      ...(yield* pythonTests(top, prepare)),
      ...knownTests
        .filter(([file]) => top.files.has(file))
        // The shell of Windows does not know `./`.
        .map(([, command]) => (onWindows ? command.replace(/^\.\//, "") : command)),
      ...(yield* makeTargets(top)),
    ].slice(0, MOST_COMMANDS);
    const language = languages.find(([file]) => top.files.has(file))?.[1];
    return cutLines([
      `Files at the top: ${line === "" ? "none, it is empty" : line}`,
      ...(language === undefined ? [] : [`Language: ${language}`]),
      ...(onWindows ? ["This is Windows: the commands of the steps run in cmd.exe."] : []),
      ...(prepare === null
        ? []
        : [`Done already before the first step: ${cut(prepare, LONGEST_LINE)}`]),
      ...(commands.length === 0
        ? ["No command that runs tests was found at the top of the project."]
        : ["Commands that are there:", ...commands.map((command) => `- ${command}`)]),
    ]);
  },
  // An agent can look for itself, so a folder that cannot be read is no reason not to draw.
  Effect.catch((cause) =>
    Effect.logWarning("The facts about a project cannot be read", { cause }).pipe(Effect.as("")),
  ),
);
