// A drawing that version 0.1.0 wrote into a project, before a step could have an effort.
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import { lastStart } from "./second-path.ts";
import { makeTestPlace, projectId, setup, watchUntil } from "./testkit.ts";

// The text of the file, as that version writes it.
const saved = `{
  "format": "combraton.workflow/1",
  "name": "Mend the login",
  "summary": "Claude Code mends the login, Codex reviews it and the tests prove it.",
  "useWhen": "You have a bug in the login.",
  "blanks": [],
  "steps": [
    {
      "id": "build",
      "name": "Mend it",
      "after": [],
      "kind": "agent",
      "agent": "claude",
      "model": "claude-opus-5-5",
      "files": "changes",
      "brief": "Find out why the login fails and mend it.",
      "gives": "the change"
    },
    {
      "id": "review",
      "name": "Review the change",
      "after": [
        "build"
      ],
      "kind": "review",
      "agent": "codex",
      "files": "reads",
      "brief": "Look for mistakes.",
      "gives": "reviewed code"
    },
    {
      "id": "tests",
      "name": "Login tests",
      "after": [
        "review"
      ],
      "kind": "check",
      "command": "npm test"
    }
  ],
  "loops": [
    {
      "from": "review",
      "backTo": "build",
      "max": 2
    }
  ]
}`;

it.live("opens and runs as it was, and its file stays the same", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const fs = yield* FileSystem.FileSystem;
    const folder = `${place.project}/.combraton/workflows`;
    const file = `${folder}/mend-the-login.json`;
    yield* fs.makeDirectory(folder, { recursive: true });
    yield* fs.writeFileString(file, saved);
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        yield* server.saveProjectSetup({ projectId, setup });
        const { templates } = yield* server.listTemplates({ projectId });
        const templateId = ".combraton/workflows/mend-the-login.json";
        expect(templates.find((one) => one.templateId === templateId)?.workflow).toEqual(
          JSON.parse(saved),
        );
        const from = { kind: "template", templateId, values: {} } as const;
        const { workId } = yield* server.createWork({ projectId, goal: "", from, chatId: null });
        const work = yield* watchUntil(server, workId, () => true);
        expect(work).toMatchObject({ workflow: JSON.parse(saved), problems: [], canRun: true });
        const { runId } = yield* server.startRun({ workId, seen: work.version });
        const { workflow } = yield* lastStart(place, runId);
        expect(workflow).toEqual(JSON.parse(saved));
        expect(JSON.stringify(workflow)).not.toContain("effort");
      }),
    );
    expect(yield* fs.readFileString(file)).toBe(saved);
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
