// Work that begins in a normal chat with a template: the chat is a card of its own in front of it, and
// every step of the template still runs.
import { builtInTemplates } from "@combraton/drawing";
import type { RunView } from "@combraton/drawing/views";
import { type FakeAgent, onWindows } from "@combraton/runner/testing";
import type { ChatNow } from "@combraton/server";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import {
  cards,
  isOver,
  isPaused,
  makePlace,
  onThisComputer,
  type OpenApp,
  theChat,
  writes,
} from "./drawingPathsTestkit.ts";
import { read, readProject, write } from "./folderTestkit.ts";

const slow = 60_000;
const chat: ChatNow = {
  agent: "claude",
  said: "We sort by date.\n\nThe newest one first.",
  isInProject: true,
  point: { chatId: theChat },
};
const approve: FakeAgent = () => Effect.succeed({ result: "Good", verdict: "approved" });
const agents: Readonly<Record<string, FakeAgent>> = {
  ...Object.fromEntries(
    builtInTemplates
      .flatMap(({ workflow }) => workflow.steps)
      .filter(({ kind }) => kind === "review")
      .map(({ name }) => [name, approve]),
  ),
  "Show the bug": writes("state.txt", () => "broken"),
  "Fix the cause": writes("state.txt", () => "mended"),
};
const agentsOf = (templateId: string) => {
  const steps = builtInTemplates.find((one) => one.templateId === templateId)?.workflow.steps ?? [];
  return steps.flatMap((step) => ("agent" in step ? [step.name] : []));
};

type CannotWatch = Effect.Error<ReturnType<OpenApp["until"]>>;

/** Gives each question of a path its first answer, until the path is over. */
const answerAll = (
  app: OpenApp,
  workId: string,
  path: RunView["path"] = "first",
  given: readonly string[] = [],
): Effect.Effect<RunView, CannotWatch> =>
  Effect.gen(function* () {
    const { server, until } = app;
    const isNew = ({ requestId }: { readonly requestId: string }) => !given.includes(requestId);
    const run = yield* until(workId, path, (one) => isOver(one) || one.requests.some(isNew));
    const request = run.requests.find(isNew);
    if (isOver(run) || request === undefined) return run;
    const { requestId } = request;
    yield* server.answer({ runId: run.runId, requestId, answer: { kind: "choose", index: 0 } });
    return yield* answerAll(app, workId, path, [...given, requestId]);
  });

/** Begins in the chat with a template, answers its blanks and presses Run. */
const begin = Effect.fnUntraced(function* ({ server }: OpenApp, templateId: string) {
  const projectId = "project-1";
  const { workflow } = builtInTemplates.find((one) => one.templateId === templateId)!;
  const values = Object.fromEntries(
    workflow.blanks.map(({ id }) => [
      id,
      id.endsWith("_command")
        ? 'sh -c "! grep -qs broken state.txt"'
        : "The newest entry comes first.",
    ]),
  );
  yield* server.saveProjectSetup({ projectId, setup: { prepareCommand: null, copyFiles: [] } });
  const from = { kind: "template", templateId, values } as const;
  const { workId } = yield* server.createWork({ projectId, goal: "", from, chatId: theChat });
  yield* server.startRun({ workId, seen: 1 });
  return workId;
});

describe("a template that begins in a chat", () => {
  // The command of "See the test fail" is `! (...)` over two lines, and cmd.exe on Windows knows neither.
  const works = builtInTemplates.filter((one) => !onWindows || one.templateId !== "fix-a-bug");
  it.live.each(works)(
    "has the chat done and runs every step of $templateId",
    ({ templateId, workflow }) =>
      Effect.gen(function* () {
        const { project, told, chats, open } = yield* makePlace(agents);
        write(project.folder, "made in the chat é.txt", "by the chat\n");
        const mine = yield* readProject(project.folder);
        chats.set(theChat, chat);
        const end = yield* open((app) =>
          Effect.flatMap(begin(app, templateId), (workId) => answerAll(app, workId)),
        );
        expect(end.state).toBe("done");
        const [first, ...others] = cards(end);
        expect(first).toBe("your_chat taken done: We sort by date.");
        expect(others.map((card) => card.split(":", 1)[0])).toEqual(
          workflow.steps.map(({ id }) => `${id} done`),
        );
        expect(told.map(({ title }) => title).toSorted()).toEqual(agentsOf(templateId).toSorted());
        for (const { brief, folder, chatId } of told) {
          expect(brief).toContain("The newest one first.");
          expect(read(folder, "made in the chat é.txt")).toBe("by the chat\n");
          expect(chatId).not.toBe(theChat);
        }
        expect(yield* readProject(project.folder)).toEqual(mine);
      }).pipe(onThisComputer),
    slow,
  );

  it.live.each([
    ["claude", agentsOf("build-then-review").slice(0, 1)],
    ["codex", []],
  ] as const)(
    "lets a builder go on in a copy of a chat of %s, and never a review",
    ([agent, goesOn]) =>
      Effect.gen(function* () {
        const { told, chats, open } = yield* makePlace(agents);
        chats.set(theChat, { ...chat, agent });
        yield* open((app) =>
          Effect.flatMap(begin(app, "build-then-review"), (workId) => answerAll(app, workId)),
        );
        expect(told).toHaveLength(2);
        const copies = told.filter(({ chatId }) => chatId !== undefined);
        expect(copies.map(({ title }) => title)).toEqual(goesOn);
      }).pipe(onThisComputer),
    slow,
  );

  it.live.each([
    ["The chat is gone", null],
    ["The chat has no answer yet", { ...chat, said: "" }],
  ] as const)(
    "says so on its card, and only there: %s",
    ([why, now]) =>
      Effect.gen(function* () {
        const { told, chats, open } = yield* makePlace(agents);
        if (now !== null) chats.set(theChat, now);
        const end = yield* open((app) =>
          Effect.flatMap(begin(app, "build-then-review"), (workId) => answerAll(app, workId)),
        );
        expect(cards(end)[0]).toBe(`your_chat taken done: ${why}, so nothing was taken from it.`);
        expect(told.map(({ title }) => title)).toEqual(agentsOf("build-then-review"));
        for (const { brief, chatId } of told) {
          expect(brief).not.toContain("nothing was taken");
          expect(chatId).toBeUndefined();
        }
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "runs a check again that the person sends back, and never the card of the chat",
    () =>
      Effect.gen(function* () {
        const { project, told, chats, open } = yield* makePlace(agents);
        write(project.folder, "state.txt", "broken before anybody began");
        chats.set(theChat, chat);
        yield* open((app) =>
          Effect.gen(function* () {
            const workId = yield* begin(app, "fix-a-bug");
            const run = yield* app.until(workId, "first", isPaused);
            expect(run.pause).toMatchObject({ stepId: "before" });
            const note = "The command is right now.";
            yield* app.server.continueRun({ runId: run.runId, redo: true, note });
            const again = yield* app.until(
              workId,
              "first",
              (one) => isPaused(one) && one.steps[1]?.round === 2,
            );
            expect(cards(again)[0]).toBe("your_chat taken done: We sort by date.");
            expect(told).toEqual([]);
          }),
        );
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "can leave the first path right after the chat, and at the step after it",
    () =>
      Effect.gen(function* () {
        for (const [stepId, taken, does] of [
          ["your_chat", ["your_chat"], ["build", "review"]],
          ["build", ["your_chat", "build"], ["review"]],
        ] as const) {
          const { told, chats, open } = yield* makePlace(agents);
          chats.set(theChat, chat);
          yield* open((app) =>
            Effect.gen(function* () {
              const workId = yield* begin(app, "build-then-review");
              const { runId } = yield* answerAll(app, workId);
              const from = { runId, stepId, note: "", by: null } as const;
              const before = told.length;
              yield* app.server.branchFrom({ ...from, kind: "branch" });
              const second = yield* answerAll(app, workId, "second");
              const reused = second.steps.filter((step) => step.reused);
              expect(reused.map((step) => step.stepId)).toEqual(taken);
              expect(told.slice(before)).toHaveLength(does.length);
              expect(second.state).toBe("done");
            }),
          );
        }
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "refuses to do the chat again",
    () =>
      Effect.gen(function* () {
        const { chats, open } = yield* makePlace(agents);
        chats.set(theChat, chat);
        yield* open((app) =>
          Effect.gen(function* () {
            const workId = yield* begin(app, "build-then-review");
            const { runId } = yield* answerAll(app, workId);
            const redo = { runId, stepId: "your_chat", kind: "redo", note: "", by: null } as const;
            const refused = yield* Effect.flip(app.server.branchFrom(redo));
            expect(refused.message).toBe(
              "This step is your own chat, so it cannot be done again here.",
            );
          }),
        );
      }).pipe(onThisComputer),
    slow,
  );
});
