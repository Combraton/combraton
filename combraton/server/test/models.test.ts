// An agent that draws can give one agent the model of another one, and so can a file.
import type { Workflow } from "@combraton/drawing";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { answers, ask, askAgain, drawnWith, good, isDrawn, says } from "./drawing-agents.ts";
import { answers as answered, asks, proved, started, workflow } from "./examples.ts";
import { lastStart } from "./second-path.ts";
import { goal, makeTestPlace, projectId, pushAll, setup, watchUntil } from "./testkit.ts";

const model = "gpt-6-luna";
const withModel = (stepId: string): Workflow => ({
  ...workflow,
  steps: workflow.steps.map((step) =>
    step.id === stepId && step.kind === "review" ? { ...step, model } : step,
  ),
});
const mixedUp = says(JSON.stringify(withModel("review")));
const trouble =
  "“Review the change” has the model “GPT-6 Luna”, and Claude Code does not have that one.";

const hint = `${trouble} Choose another model on its card.`;

describe("a model of another agent", () => {
  it.live("sends a drawing back to the agent that drew it", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      place.agents.mixedUpModel = model;
      place.agents.answer = answers(place, mixedUp, says(good));
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* ask(server);
          const work = yield* watchUntil(server, workId, isDrawn);
          expect(work).toMatchObject({ state: "draft", workflow, problems: [] });
          expect(place.agents.asked).toHaveLength(2);
          expect(place.agents.asked[1]?.brief).toContain(trouble);
          // Without this sentence the wish of the person would be gone, and nobody tells them.
          expect(place.agents.asked[1]?.brief).toContain(
            "The summary must not say that the agent uses that model. When the person asked for it, say there that this agent does not have it.",
          );
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("starts no run, and names the step", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      place.agents.mixedUpModel = model;
      place.agents.answer = answers(place, mixedUp, mixedUp, mixedUp);
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* server.saveProjectSetup({ projectId, setup });
          const { workId } = yield* ask(server);
          const work = yield* watchUntil(server, workId, isDrawn);
          // Said on the page before anybody presses Run. It is a hint, as the lists can change.
          expect(work).toMatchObject({
            state: "draft",
            workflow: withModel("review"),
            canRun: true,
            problems: [{ level: "look", stepId: "review", text: hint }],
          });
          const start = server.startRun({ workId, seen: work.version });
          expect(yield* Effect.flip(start)).toMatchObject({
            reason: "cannotRun",
            message: trouble,
            nextAction: "Choose another model on its card.",
          });
          expect((yield* watchUntil(server, workId, () => true)).runs).toEqual([]);

          const by = { workId, basedOn: work.version, values: {} };
          place.agents.answer = answers(place, mixedUp, mixedUp, mixedUp);
          yield* askAgain(server, workId);
          expect((yield* watchUntil(server, workId, isDrawn)).lastChange).toContain(
            `${trouble} Choose another model on its card, then ask again.`,
          );
          yield* server.changeWorkflow({ ...by, workflow });
          const changed = yield* watchUntil(server, workId, ({ version }) => version > by.basedOn);
          yield* server.startRun({ workId, seen: changed.version });
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("never takes the place of a drawing that can run", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      place.agents.mixedUpModel = model;
      const wordy = { ...workflow, summary: "It mends the login. ".repeat(40) };
      const first = yield* drawnWith(place, says(JSON.stringify(wordy)), mixedUp, mixedUp);
      expect(place.agents.asked).toHaveLength(3);
      expect(first).toMatchObject({ state: "draft", workflow: wordy, canRun: true });
      place.agents.answer = answers(place, mixedUp, mixedUp, mixedUp);
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* askAgain(server, first.workId);
          const work = yield* watchUntil(server, first.workId, isDrawn);
          expect(work.workflow).toEqual(wordy);
          expect(work.lastChange).toContain(`${trouble} Say it in other words.`);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("does not count on a step that the chat did already", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      place.agents.mixedUpModel = model;
      const chatId = "a normal chat";
      place.chats.set(chatId, {
        agent: "codex",
        said: "The login is mended.",
        isInProject: true,
        point: { chatId },
      });
      const [build, ...others] = workflow.steps;
      const steps = [{ ...build!, agent: "claude", model } as const, ...others];
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* server.saveProjectSetup({ projectId, setup });
          const from = { kind: "workflow", workflow: { ...workflow, steps } } as const;
          const { workId } = yield* server.createWork({ projectId, goal, from, chatId });
          expect((yield* watchUntil(server, workId, () => true)).problems).toEqual([]);
          // Also not when an agent changes something else and leaves that step as it is.
          const changed = { ...workflow, name: "Mend it", steps };
          place.agents.answer = answers(place, says(JSON.stringify(changed)));
          yield* askAgain(server, workId);
          const work = yield* watchUntil(server, workId, isDrawn);
          expect(work).toMatchObject({ workflow: { name: "Mend it" }, problems: [] });
          const { runId } = yield* server.startRun({ workId, seen: work.version });
          const { reused } = yield* lastStart(place, runId);
          expect(reused.map(({ stepId }) => stepId)).toEqual(["build"]);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("is not saved in a template", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      place.agents.mixedUpModel = model;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const input = { projectId, share: false, replaces: null };
          expect(
            yield* server.saveTemplate({ ...input, workflow: withModel("review") }),
          ).toMatchObject({ template: null, problems: [{ stepId: "review", text: trouble }] });
          expect((yield* server.saveTemplate({ ...input, workflow })).template).not.toBeNull();
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("stops a second path only when the step has to work again", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* server.saveProjectSetup({ projectId, setup });
          const from = { kind: "workflow", workflow: withModel("review") } as const;
          const { workId } = yield* server.createWork({ projectId, goal, from, chatId: null });
          const { runId } = yield* server.startRun({ workId, seen: 1 });
          yield* lastStart(place, runId);
          yield* pushAll(place, runId, [...proved, started("decide"), asks]);
          yield* pushAll(place, runId, [answered(0), { type: "finished" }]);
          yield* watchUntil(server, workId, ({ state }) => state === "done");

          place.agents.mixedUpModel = model;
          const redo = { runId, kind: "redo", note: "", by: null } as const;
          expect(
            yield* Effect.flip(server.branchFrom({ ...redo, stepId: "review" })),
          ).toMatchObject({
            reason: "cannotRun",
            message: trouble,
            nextAction: "Choose another model for this step.",
          });
          expect(yield* Effect.flip(server.branchFrom({ ...redo, stepId: "build" }))).toMatchObject(
            {
              message: trouble,
              nextAction: "Change the model in the drawing, then press “Run it again”.",
            },
          );
          const second = yield* server.branchFrom({ ...redo, stepId: "tests" });
          expect(
            (yield* lastStart(place, second.runId)).reused.map(({ stepId }) => stepId),
          ).toEqual(["build", "review"]);
        }),
      );
    }).pipe(Effect.scoped),
  );
});
