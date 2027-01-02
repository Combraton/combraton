// "Copy with a new goal": a new draft with the same steps and the same answers.
import { type Workflow, withChatInFront } from "@combraton/drawing";
import { describe, expect } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { workflow } from "./examples.ts";
import { firstRun, onServer } from "./more-runs.ts";
import { goal, projectId, watchUntil } from "./testkit.ts";

const newGoal = "The login fails on Mondays.";

/** The small drawing with two blanks, one of them in the command that a shell runs. */
const withBlanks: Workflow = {
  ...workflow,
  name: "Mend {{what}}",
  blanks: [
    { id: "what", ask: "What is broken?", example: "the menu" },
    { id: "place", ask: "Where are its tests?", example: "src/menu" },
  ],
  steps: workflow.steps.map((step) => {
    if (step.kind === "check") return { ...step, command: "npm test {{place}}" };
    return step.id === "build" && step.kind === "agent"
      ? { ...step, brief: "Mend {{what}}" }
      : step;
  }),
};
const values = { what: "the login", place: "src/login" };

describe("a copy with a new goal", () => {
  onServer(
    "is a new draft with the same steps, and the old work stays as it is",
    Effect.fnUntraced(function* (place, server) {
      const { workId } = yield* firstRun(place, server);
      const copy = yield* server.copyWork({ workId, seen: 1, goal: ` ${newGoal} ` });
      const shown = yield* watchUntil(server, copy.workId, () => true);
      expect(shown).toMatchObject({
        state: "draft",
        goal: newGoal,
        title: "Copy of Mend the login",
        origin: { kind: "person", copyOf: workId },
        workflow: { ...workflow, name: "Copy of Mend the login" },
        runs: [],
      });
      const old = yield* watchUntil(server, workId, () => true);
      expect(old).toMatchObject({ goal, title: "Mend the login", state: "done" });
    }),
  );

  onServer(
    "keeps the answers in their blanks, so that a command with one is read again",
    Effect.fnUntraced(function* (_place, server) {
      const from = { kind: "workflow", workflow: withBlanks, values } as const;
      const { workId } = yield* server.createWork({ projectId, goal, from, chatId: null });
      const first = yield* watchUntil(server, workId, () => true);
      expect(first.values).toEqual(values);
      const copy = yield* server.copyWork({ workId, seen: 1, goal: newGoal });
      const shown = yield* watchUntil(server, copy.workId, () => true);
      expect(shown.values).toEqual(values);
      expect(shown.workflow?.steps[2]).toMatchObject({ command: "npm test {{place}}" });
      expect(shown.goal).toBe(newGoal);
      expect(shown.title).toBe("Copy of Mend the login");
    }),
  );

  onServer(
    "puts the new goal where the old one was: in the first question of a template",
    Effect.fnUntraced(function* (_place, server) {
      const from = { kind: "workflow", workflow: withBlanks, values } as const;
      const { workId } = yield* server.createWork({ projectId, goal: "", from, chatId: null });
      const copy = yield* server.copyWork({ workId, seen: 1, goal: newGoal });
      const shown = yield* watchUntil(server, copy.workId, () => true);
      expect(shown.values).toEqual({ ...values, what: newGoal });
      expect(shown.goal).toBe(newGoal);
    }),
  );

  onServer(
    "gets a name that no other work of the project has",
    Effect.fnUntraced(function* (place, server) {
      const { workId } = yield* firstRun(place, server);
      const titles: string[] = [];
      let from = workId;
      for (const _ of [1, 2, 3]) {
        const copy = yield* server.copyWork({ workId: from, seen: 1, goal: newGoal });
        titles.push((yield* watchUntil(server, copy.workId, () => true)).title);
        from = copy.workId;
      }
      expect(titles).toEqual([
        "Copy of Mend the login",
        "Copy 2 of Mend the login",
        "Copy 3 of Mend the login",
      ]);
    }),
  );

  onServer(
    "leaves out the card of a chat, because it began in none",
    Effect.fnUntraced(function* (_place, server) {
      const from = { kind: "workflow", workflow: withChatInFront(workflow, "codex") } as const;
      const { workId } = yield* server.createWork({ projectId, goal, from, chatId: null });
      const copy = yield* server.copyWork({ workId, seen: 1, goal: newGoal });
      const shown = yield* watchUntil(server, copy.workId, () => true);
      expect(shown.workflow?.steps).toEqual(workflow.steps);
    }),
  );

  onServer(
    "needs a goal, and the drawing that the person looked at",
    Effect.fnUntraced(function* (place, server) {
      const { workId } = yield* firstRun(place, server);
      const empty = yield* Effect.flip(server.copyWork({ workId, seen: 1, goal: "  " }));
      expect(empty.message).toBe("There is no goal yet.");
      const other = { ...workflow, name: "Mend it better" };
      yield* server.changeWorkflow({ workId, basedOn: 1, workflow: other, values: {} });
      const older = yield* Effect.flip(server.copyWork({ workId, seen: 1, goal: newGoal }));
      expect(older.message).toBe("This drawing has changed since you looked at it.");
      expect((yield* server.projectWork({ projectId })).works).toHaveLength(1);
    }),
  );
});
