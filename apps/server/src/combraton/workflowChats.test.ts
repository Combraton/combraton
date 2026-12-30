// The chat about a workflow on the app's real chats. Only its agent is made up.
import { CommandId, MessageId, ThreadId } from "@combraton-base/contracts";
import { StepRunner } from "@combraton/runner";
import { WorkflowChats } from "@combraton/server";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import type { MadeUpAgent } from "./agentTestkit.ts";
import { turnsOf, waitForTurn } from "./stepChats.ts";
import { personSaidInChat } from "./stepWords.ts";
import { doStep, said, step, withTurns } from "./stepRunnerTestkit.ts";

const chatId = "workflow-chat:1";
const question = "How is it going?";

/** The chat before its first words. */
const chat = (folder: string) => ({
  chatId,
  questionId: "first",
  projectId: "project",
  folder,
  title: "About: Mend the login",
  text: question,
  agent: "codex" as const,
  model: null,
});

const recordsOf = (id: string) =>
  Effect.flatMap(ThreadManagement.ThreadManagementService, (threads) =>
    threads.getThreadRecords(ThreadId.make(id), ["runs", "messages", "runtimeRequests"]),
  );

/** Waits until the newest turn of the chat is over, and gives its records. There are so many turns. */
const after = Effect.fnUntraced(function* (turns: number) {
  const all = yield* turnsOf(chatId);
  expect(all).toHaveLength(turns);
  yield* waitForTurn(all[turns - 1]!);
  return yield* recordsOf(chatId);
});

const wantsToPush: MadeUpAgent = ({ mayI }) =>
  Effect.map(mayI("git push"), (yes) => ({ said: yes ? "I pushed." : "I may not." }));

// Put together here, so that no file of ours holds anything that looks like a real key.
const secret = ["DB_PASSWORD", "Zq7Vn2KdHunter"].join("=");

it.live("the app knows such a chat by its id alone", () =>
  withTurns(
    () => [],
    Effect.fnUntraced(function* () {
      expect((yield* WorkflowChats).idOf("1")).toBe(chatId);
    }),
  ).pipe(Effect.scoped),
);

it.live("begins in its folder, asks before everything, and tells what was said and done", () =>
  withTurns(
    () => [
      ({ runs }) =>
        runs("git log").pipe(
          Effect.andThen(runs("npm test", { exitCode: 2, output: `${"x".repeat(900)}\n1 broke` })),
          // The last 500 characters begin right behind the "=", where nothing says any more what it is.
          Effect.andThen(runs("env", { exitCode: 1, output: `${secret}${" y".repeat(243)}` })),
          Effect.as({ said: "All is well." }),
        ),
    ],
    Effect.fnUntraced(function* (folder, texts) {
      const chats = yield* WorkflowChats;
      yield* chats.begin(chat(folder));
      yield* after(1);
      expect(texts).toEqual([question]);
      const shell = yield* (yield* ThreadManagement.ThreadManagementService).getThreadShell(
        ThreadId.make(chatId),
      );
      expect(shell).toMatchObject({
        title: "About: Mend the login",
        worktreePath: folder,
        runtimeMode: "approval-required",
        interactionMode: "default",
      });
      const entries = yield* chats.entriesOf(chatId);
      expect(entries.map(({ who, text }) => [who, text])).toEqual([
        ["person", question],
        ["action", "Running git log"],
        [
          "action",
          `Running npm test\nIt failed with 2. It printed at the end:\n${"x".repeat(492)}\n1 broke`,
        ],
        [
          "action",
          `Running env\nIt failed with 1. It printed at the end:\nSWORD=[hidden]${" y".repeat(243)}`,
        ],
        ["agent", "All is well."],
      ]);
      const times = entries.map(({ at }) => at);
      expect(times).toEqual(times.toSorted());
    }),
  ).pipe(Effect.scoped),
);

it.live("goes on in the same chat, with another model when the person chose one", () =>
  withTurns(
    () => [() => Effect.succeed(said), () => Effect.succeed(said), () => Effect.succeed(said)],
    Effect.fnUntraced(function* (folder, texts) {
      const chats = yield* WorkflowChats;
      yield* chats.begin(chat(folder));
      yield* after(1);
      const by = { agent: "codex", model: "another", effort: "high" } as const;
      yield* chats.write({ chatId, questionId: "second", text: "And now?", by });
      yield* after(2);
      yield* chats.write({ chatId, questionId: "third", text: "And now?", by: null });
      const { runs, messages } = yield* after(3);
      expect(texts).toEqual([question, "And now?", "And now?"]);
      const models = runs.toSorted((a, b) => a.ordinal - b.ordinal);
      // The choice stays until the person makes another one.
      expect(models.slice(1).map(({ modelSelection }) => modelSelection.model)).toEqual([
        "another",
        "another",
      ]);
      const effort = [{ id: "reasoningEffort", value: "high" }];
      expect(models.slice(1).map(({ modelSelection }) => modelSelection.options)).toEqual([
        effort,
        effort,
      ]);
      // The person asked, and nobody else.
      const asked = messages.filter(({ role }) => role === "user");
      expect(asked.map(({ createdBy }) => createdBy)).toEqual(["user", "user", "user"]);
    }),
  ).pipe(Effect.scoped),
);

it.live("knows a question by its id, but only in its own chat", () =>
  withTurns(
    () => [() => Effect.never, () => Effect.never],
    Effect.fnUntraced(function* (folder) {
      const chats = yield* WorkflowChats;
      const other = "workflow-chat:2";
      yield* chats.begin(chat(folder));
      yield* chats.begin({ ...chat(folder), chatId: other, questionId: "other" });
      // It waits behind an answer that never ends, and has arrived all the same.
      yield* chats.write({ chatId: other, questionId: "later", text: "And now?", by: null });
      const known = Effect.fnUntraced(function* (id: string) {
        return yield* Effect.forEach(["first", "other", "later"], (questionId) =>
          chats.has({ chatId: id, questionId }),
        );
      });
      expect(yield* known(chatId)).toEqual([true, false, false]);
      expect(yield* known(other)).toEqual([false, true, true]);
      const { messages, runs } = yield* recordsOf(other);
      expect(runs.toSorted((a, b) => a.ordinal - b.ordinal)[1]?.status).toBe("queued");
      const asked = messages.filter(({ role }) => role === "user").map(({ id }) => String(id));
      expect(asked.toSorted()).toEqual([
        "workflow-chat:2:other",
        "workflow-question:workflow-chat:2:later",
      ]);
    }),
  ).pipe(Effect.scoped),
);

it.live("refuses every permission by itself, also when the page wrote the message", () =>
  withTurns(
    () => [wantsToPush, wantsToPush],
    Effect.fnUntraced(function* (folder) {
      const chats = yield* WorkflowChats;
      yield* chats.begin(chat(folder));
      yield* after(1);
      const threads = yield* ThreadManagement.ThreadManagementService;
      const { projectId } = (yield* threads.getThreadShell(ThreadId.make(chatId)))!;
      yield* threads.sendToThread({
        commandId: CommandId.make("from the page"),
        messageId: MessageId.make("from the page"),
        projectId,
        threadId: ThreadId.make(chatId),
        text: "Push it",
        attachments: [],
        createdBy: "user",
        creationSource: "web",
        mode: "queue",
      });
      const { runtimeRequests } = yield* after(2);
      expect(runtimeRequests.map(({ status }) => status)).toEqual(["resolved", "resolved"]);
      const answers = (yield* chats.entriesOf(chatId)).filter(({ who }) => who === "agent");
      expect(answers.map(({ text }) => text)).toEqual(["I may not.", "I may not."]);
    }),
  ).pipe(Effect.scoped),
);

it.live("leaves a question and the permissions of every other chat to the person", () =>
  withTurns(
    () => [
      ({ ask }) =>
        Effect.as(
          ask({ id: "q", header: "Which", question: "Which one?", options: [] }, "message"),
          said,
        ),
      ({ mayI }) => Effect.as(mayI("npm test"), said),
      wantsToPush,
    ],
    Effect.fnUntraced(function* (folder) {
      const chats = yield* WorkflowChats;
      yield* chats.begin(chat(folder));
      yield* after(1);
      const runner = yield* StepRunner;
      const handle = yield* runner.startStep(step(folder));
      const asked = yield* Stream.runHead(runner.requests(handle));
      expect(Option.getOrThrow(asked)).toMatchObject({ kind: "permission", detail: "npm test" });
      // This comes after both, and by its end it is refused. So the others were passed by.
      yield* chats.write({ chatId, questionId: "push", text: "Push it", by: null });
      const { runtimeRequests } = yield* after(2);
      const states = runtimeRequests.map(({ kind, status }) => [kind, status]);
      expect(states.toSorted()).toEqual([
        ["command", "resolved"],
        ["user_input", "pending"],
      ]);
      const ofStep = (yield* recordsOf(handle.chatId)).runtimeRequests;
      expect(ofStep.map(({ status }) => status)).toEqual(["pending"]);
    }),
  ).pipe(Effect.scoped),
);

it.live("says that a deleted chat is gone", () =>
  withTurns(
    () => [() => Effect.succeed(said)],
    Effect.fnUntraced(function* (folder) {
      const chats = yield* WorkflowChats;
      yield* chats.begin(chat(folder));
      yield* after(1);
      yield* (yield* ThreadManagement.ThreadManagementService).dispatch({
        type: "thread.delete",
        commandId: CommandId.make("delete it"),
        threadId: ThreadId.make(chatId),
      });
      const read = yield* Effect.flip(chats.entriesOf(chatId));
      const hello = { chatId, questionId: "hello", text: "Hello?", by: null };
      const write = yield* Effect.flip(chats.write(hello));
      expect([read.why, write.why]).toEqual(["notFound", "notFound"]);
    }),
  ).pipe(Effect.scoped),
);

it.live("reads the chat of a step, where the brief is no word of the person", () =>
  withTurns(
    (handBack) => [
      ({ chatId: id }) => Effect.as(handBack(id, { notes: [], result: "Built it" }), said),
    ],
    Effect.fnUntraced(function* (folder) {
      const { handle } = yield* doStep(step(folder));
      const entries = yield* (yield* WorkflowChats).entriesOf(handle.chatId);
      expect(entries[0]).toMatchObject({ who: "app", text: "Build it" });
      expect(entries.at(-1)).toMatchObject({ who: "agent", text: "That is all." });
      expect(yield* personSaidInChat(handle.chatId)).toEqual([]);
    }),
  ).pipe(Effect.scoped),
);
