import type { Workflow } from "@combraton/drawing";
import type { ProjectSetup } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Stream from "effect/Stream";

import type { Handlers } from "../src/index.ts";
import { workflow } from "./examples.ts";
import { makeTestPlace, projectId, watchUntil } from "./testkit.ts";

const nothingToPrepare: ProjectSetup = { prepareCommand: null, copyFiles: [] };
const from = { kind: "workflow", workflow } as const;
const createWork = (server: Handlers, chatId: string | null = null) =>
  server.createWork({ projectId, goal: " Mend it ", from, chatId });
const rowsNow = (server: Handlers) =>
  server.watchAllWork({}).pipe(
    Stream.runHead,
    Effect.map((first) =>
      first._tag === "Some" && first.value.type === "whole" ? first.value.rows : [],
    ),
  );

describe("a new piece of work", () => {
  it.live("is there with its drawing, and stays there", () =>
    Effect.gen(function* () {
      const { whileOpen } = yield* makeTestPlace;
      const workId = yield* whileOpen((server) =>
        Effect.map(createWork(server), (made) => made.workId),
      );
      yield* whileOpen(
        Effect.fnUntraced(function* (server) {
          expect(yield* watchUntil(server, workId, () => true)).toMatchObject({
            goal: "Mend it",
            title: "Mend the login",
            origin: { kind: "person" },
            state: "draft",
            startedFromChat: null,
            workflow,
            runs: [],
          });
          expect(yield* rowsNow(server)).toMatchObject([
            { workId, state: "draft", requests: 0, now: "Not started yet.", archived: false },
          ]);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("remembers the chat it began in, and which card that is", () =>
    Effect.gen(function* () {
      const { whileOpen } = yield* makeTestPlace;
      yield* whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* createWork(server, "chat-1");
          const work = yield* watchUntil(server, workId, () => true);
          expect(work.startedFromChat).toEqual({ chatId: "chat-1", stepId: "build" });
          expect(work.origin).toEqual({ kind: "chat", chatId: "chat-1" });
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("keeps the person's answers without the marks that came along with copied text", () =>
    Effect.gen(function* () {
      const { whileOpen } = yield* makeTestPlace;
      yield* whileOpen(
        Effect.fnUntraced(function* (server) {
          const pasted = { feature: "\u200eA\u200b bird", test_command: "\ufeffnpm test" };
          const template = {
            kind: "template",
            templateId: "build-a-feature",
            values: pasted,
          } as const;
          const { workId } = yield* server.createWork({
            projectId,
            goal: "",
            from: template,
            chatId: null,
          });
          const made = yield* watchUntil(server, workId, () => true);
          expect(made.values).toEqual({ feature: "A bird", test_command: "npm test" });
          const values = { feature: "An\u00ad owl" };
          yield* server.changeWorkflow({ workId, basedOn: 1, workflow, values });
          const changed = yield* watchUntil(server, workId, () => true);
          expect(changed.values).toEqual({ feature: "An owl" });
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("is refused for a project or a template that is not there", () =>
    Effect.gen(function* () {
      const { whileOpen } = yield* makeTestPlace;
      yield* whileOpen(
        Effect.fnUntraced(function* (server) {
          const work = { projectId, goal: "", chatId: null };
          const template = { kind: "template", templateId: "none", values: {} } as const;
          const errors = yield* Effect.all([
            Effect.flip(server.createWork({ ...work, projectId: "gone", from })),
            Effect.flip(server.createWork({ ...work, from: template })),
          ]);
          expect(errors.map(({ reason }) => reason)).toEqual(["notFound", "notFound"]);
          expect(yield* rowsNow(server)).toEqual([]);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("can be archived and unarchived, but not while it runs", () =>
    Effect.gen(function* () {
      const { whileOpen } = yield* makeTestPlace;
      yield* whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* createWork(server);
          yield* server.archiveWork({ workId, archived: true });
          expect(yield* rowsNow(server)).toMatchObject([{ workId, archived: true }]);
          yield* server.saveProjectSetup({ projectId, setup: nothingToPrepare });
          const start = server.startRun({ workId, seen: 1 });
          expect((yield* Effect.flip(start)).nextAction).toBe("Unarchive it first.");
          yield* server.archiveWork({ workId, archived: false });
          yield* start;
          const refused = yield* Effect.flip(server.archiveWork({ workId, archived: true }));
          expect(refused.nextAction).toBe("End the run first, then archive it.");
        }),
      );
    }).pipe(Effect.scoped),
  );
});

describe("an edit", () => {
  const withBrief = (stepId: string, brief: string): Workflow => ({
    ...workflow,
    steps: workflow.steps.map((step) =>
      step.id === stepId && (step.kind === "agent" || step.kind === "review")
        ? { ...step, brief }
        : step,
    ),
  });

  it.live("is refused when another page has changed the drawing in the meantime", () =>
    Effect.gen(function* () {
      const { whileOpen } = yield* makeTestPlace;
      yield* whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* createWork(server);
          const [first, second] = [
            withBrief("build", "Use UTC."),
            withBrief("review", "Be strict."),
          ];
          const edit = { workId, basedOn: 1, values: {} };
          yield* server.changeWorkflow({ ...edit, workflow: first });
          expect(
            yield* Effect.flip(server.changeWorkflow({ ...edit, workflow: second })),
          ).toMatchObject({
            reason: "notNow",
            message: "This drawing was changed somewhere else in the meantime.",
            nextAction: "Look at it again, then make your change once more.",
          });
          const drawing = watchUntil(server, workId, () => true);
          expect((yield* drawing).workflow).toEqual(first);
          yield* server.changeWorkflow({ ...edit, basedOn: 2, workflow: second });
          expect((yield* drawing).workflow).toEqual(second);
        }),
      );
    }).pipe(Effect.scoped),
  );
});

describe("Run is refused with a sentence and one thing to do", () => {
  it.live("when a blank is empty, and the project was never asked about its folders", () =>
    Effect.gen(function* () {
      const { whileOpen } = yield* makeTestPlace;
      yield* whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* createWork(server);
          expect(yield* Effect.flip(server.startRun({ workId, seen: 1 }))).toMatchObject({
            reason: "setupNeeded",
            nextAction: "Say which command prepares it and which files may be copied.",
          });
          const blank = { id: "when", ask: "On which day does it fail?", example: "Sunday" };
          const steps = workflow.steps.map((step) =>
            step.kind === "agent" ? { ...step, brief: "Mend what fails on {{when}}." } : step,
          );
          const withBlank = { ...workflow, blanks: [blank], steps };
          yield* server.changeWorkflow({
            workId,
            basedOn: 1,
            workflow: withBlank,
            values: { when: " " },
          });
          expect(yield* Effect.flip(server.startRun({ workId, seen: 2 }))).toMatchObject({
            reason: "cannotRun",
            message: "This still needs your answer: On which day does it fail?",
          });
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("when the person's words make a command that a drawing may not have", () =>
    Effect.gen(function* () {
      const { whileOpen, runner } = yield* makeTestPlace;
      yield* whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* server.saveProjectSetup({ projectId, setup: nothingToPrepare });
          const values = { what_to_build: "A list of orders", proof_command: "git push --force" };
          const { workId } = yield* server.createWork({
            projectId,
            goal: "",
            from: { kind: "template", templateId: "build-then-review", values },
            chatId: null,
          });
          const work = yield* watchUntil(server, workId, () => true);
          expect(work).toMatchObject({
            goal: "A list of orders",
            title: "A list of orders",
            origin: { kind: "template", templateId: "build-then-review" },
            values,
          });
          expect((yield* Effect.flip(server.startRun({ workId, seen: 1 }))).reason).toBe(
            "cannotRun",
          );

          const { workflow: drawing } = work;
          if (drawing === null) throw new Error("The template has a drawing.");
          const better = { ...values, proof_command: "npm test" };
          yield* server.changeWorkflow({ workId, basedOn: 1, workflow: drawing, values: better });
          yield* server.startRun({ workId, seen: 2 });
          yield* watchUntil(server, workId, ({ runs }) => runs[0]?.now === "The next step starts.");
          const [order] = yield* runner.orders;
          const sent = order?.order === "start" ? order.input.workflow : null;
          expect(order?.order === "start" ? order.input.goal : null).toBe("A list of orders");
          expect(sent?.blanks).toEqual([]);
          expect(sent?.steps.find(({ kind }) => kind === "check")).toMatchObject({
            command: "npm test",
          });
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("when the project is no git repository", () =>
    Effect.gen(function* () {
      const { whileOpen, project } = yield* makeTestPlace;
      const fs = yield* FileSystem.FileSystem;
      yield* fs.remove(`${project}/.git`, { recursive: true });
      yield* whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* createWork(server);
          expect(yield* Effect.flip(server.startRun({ workId, seen: 1 }))).toMatchObject({
            reason: "notGit",
            nextAction: "Run “git init” in it and commit your files, then press Run.",
          });
          expect((yield* watchUntil(server, workId, () => true)).runs).toEqual([]);
          const { problem, refusal } = yield* server.getProject({ projectId });
          expect(problem).toBe("notGit");
          expect(refusal?.nextAction).toMatch(/^Run “git init” in it .* then try again\.$/);
        }),
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );
});

describe("a project", () => {
  it.live("suggests what fits its files, copies nothing by itself and remembers the answer", () =>
    Effect.gen(function* () {
      const { whileOpen, project } = yield* makeTestPlace;
      const fs = yield* FileSystem.FileSystem;
      yield* whileOpen(
        Effect.fnUntraced(function* (server) {
          expect(yield* server.getProject({ projectId })).toEqual({
            projectId,
            problem: null,
            setup: null,
            suggestion: { prepareCommand: "npm ci", ignoredFiles: [".env"] },
            drawingRules: "",
          });
          yield* fs.remove(`${project}/package-lock.json`);
          const { suggestion } = yield* server.getProject({ projectId });
          expect(suggestion.prepareCommand).toBeNull();
          const save = (setup: ProjectSetup) => server.saveProjectSetup({ projectId, setup });
          for (const file of ["../secret", "/etc/hosts", "a/../../b", " "]) {
            const refused = yield* Effect.flip(save({ prepareCommand: null, copyFiles: [file] }));
            expect(refused.reason, file).toBe("wrongInput");
          }
          yield* save({ prepareCommand: "  ", copyFiles: [] });
          expect((yield* server.getProject({ projectId })).setup).toEqual(nothingToPrepare);
          yield* save({ prepareCommand: "make setup", copyFiles: [".env", ".env"] });
        }),
      );
      const { setup } = yield* whileOpen((server) => server.getProject({ projectId }));
      expect(setup).toEqual({ prepareCommand: "make setup", copyFiles: [".env"] });
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );
});
