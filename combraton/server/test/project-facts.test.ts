import { type SetupRecord } from "../src/records.ts";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import type * as Path from "effect/Path";
import type * as Scope from "effect/Scope";

import { workflow } from "./examples.ts";
import { goal, makeTestPlace, projectId, watchUntil } from "./testkit.ts";

/** What an agent is told about a project with these files. The one of the tests is emptied first. */
const factsOf = Effect.fnUntraced(function* (
  files: Readonly<Record<string, string>>,
  prepareCommand?: typeof SetupRecord.Type.prepareCommand,
) {
  const place = yield* makeTestPlace;
  const fs = yield* FileSystem.FileSystem;
  for (const name of yield* fs.readDirectory(place.project)) {
    if (name !== ".git") yield* fs.remove(`${place.project}/${name}`);
  }
  for (const [name, text] of Object.entries(files)) {
    if (name.endsWith("/")) yield* fs.makeDirectory(`${place.project}/${name}`);
    else yield* fs.writeFileString(`${place.project}/${name}`, text);
  }
  const said = JSON.stringify(workflow);
  place.agents.answer = () => Effect.succeed({ result: "Done", said });
  yield* place.whileOpen(
    Effect.fnUntraced(function* (server) {
      if (prepareCommand !== undefined) {
        yield* server.saveProjectSetup({ projectId, setup: { prepareCommand, copyFiles: [] } });
      }
      const from = { kind: "agent", agent: "claude", model: null } as const;
      const { workId } = yield* server.createWork({ projectId, goal, from, chatId: null });
      yield* watchUntil(server, workId, ({ state }) => state === "draft");
    }),
  );
  const brief = place.agents.asked[0]?.brief ?? "";
  return /About the project\n([^]*?)\n\nThe goal\n/.exec(brief)?.[1];
});

const live = <E>(
  name: string,
  test: Effect.Effect<void, E, FileSystem.FileSystem | Path.Path | Scope.Scope>,
) => it.live(name, () => test.pipe(Effect.scoped, Effect.provide(NodeServices.layer)));

live(
  "a project with scripts",
  Effect.gen(function* () {
    const scripts = { test: "vitest run", lint: "eslint .", odd: 7 };
    const facts = yield* factsOf({
      "package.json": JSON.stringify({ name: "birds", scripts }),
      "pnpm-lock.yaml": "",
      "tsconfig.json": "{}",
      "src/": "",
    });
    expect(facts).toBe(
      [
        "Files at the top: package.json, pnpm-lock.yaml, src/, tsconfig.json",
        "Language: TypeScript",
        "Done already before the first step: pnpm install --frozen-lockfile",
        "Commands that are there:",
        "- pnpm run test (runs: vitest run)",
        "- pnpm run lint (runs: eslint .)",
      ].join("\n"),
    );
  }),
);

live(
  "a Python project, in the way it was prepared",
  Effect.gen(function* () {
    const files = {
      "requirements.txt": "pytest==9.0\n",
      "app.py": "",
      Makefile: "all: x\nY := 1\n",
    };
    expect(yield* factsOf(files)).toBe(
      [
        "Files at the top: Makefile, app.py, requirements.txt",
        "Language: Python",
        "Done already before the first step: python3 -m venv .venv && .venv/bin/pip install -r requirements.txt",
        "Commands that are there:",
        "- .venv/bin/python -m pytest",
        "- make all",
      ].join("\n"),
    );
    expect(yield* factsOf(files, null)).toContain("- python3 -m pytest");
    const uv = { "pyproject.toml": '[dependency-groups]\ndev = ["pytest"]', "uv.lock": "" };
    expect(yield* factsOf(uv)).toContain("- uv run pytest");
  }),
);

live(
  "a project without any test, and one that cannot be read",
  Effect.gen(function* () {
    const scripts = { test: 'echo "Error: no test specified" && exit 1' };
    expect(yield* factsOf({ "package.json": JSON.stringify({ scripts }) })).toBe(
      [
        "Files at the top: package.json",
        "Language: JavaScript",
        "No command that runs tests was found at the top of the project.",
      ].join("\n"),
    );
    expect(yield* factsOf({ "package.json": "{ broken" })).toContain("No command that runs tests");
    expect(yield* factsOf({})).toContain("Files at the top: none, it is empty");
  }),
);
