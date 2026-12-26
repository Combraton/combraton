import { CommandId, MessageId, ThreadId } from "@combraton-base/contracts";
import { StepRunner } from "@combraton/runner";
import { Chats } from "@combraton/server";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { expect, it } from "@effect/vitest";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import { layerChats } from "./chats.ts";
import { doStep, said, step, withTurns } from "./stepRunnerTestkit.ts";

const layerHere = layerChats.pipe(Layer.provide(NodeCrypto.layerDigest));

const turns: Readonly<Record<string, readonly string[]>> = {
  "at work": ["completed", "running"],
  "in the queue": ["interrupted", "queued"],
  waiting: ["waiting"],
  through: ["completed", "failed", "interrupted", "cancelled", "rolled_back"],
  new: [],
};

const byTheApp = { role: "user", createdBy: "system", creationSource: "server" };
const answer = { role: "assistant", createdBy: "agent", creationSource: "provider" };
const drawn = [byTheApp, answer];

/** Who wrote in a chat, as the app keeps it. */
const messages: Readonly<Record<string, readonly (typeof answer)[]>> = {
  new: [],
  "only used by our server": drawn,
  // The app itself lets an agent go on after a restart, after a limit and after a command.
  "continued by the app": [
    ...drawn,
    { role: "user", createdBy: "agent", creationSource: "server" },
    { role: "user", createdBy: "agent", creationSource: "provider" },
  ],
  "written in on the page": [
    ...drawn,
    { role: "user", createdBy: "user", creationSource: "web" },
    answer,
  ],
  "written in by answering a question": [
    ...drawn,
    { role: "user", createdBy: "user", creationSource: "server" },
  ],
  "written in by an agent of another chat": [
    ...drawn,
    { role: "user", createdBy: "agent", creationSource: "mcp" },
  ],
};

/** The chats above, one that was deleted, and one that nobody can read. */
const threads = {
  getThreadShell: (id: ThreadId) =>
    id === "broken"
      ? Effect.fail("The disk is full.")
      : Effect.succeed(id in turns || id in messages ? { deletedAt: null } : null),
  getThreadRecords: (
    id: ThreadId,
    _: unknown,
    { messageRoles = [] }: { readonly messageRoles?: readonly string[] } = {},
  ) =>
    Effect.succeed({
      runs: turns[id]?.map((status, ordinal) => ({ status, ordinal })),
      messages: messages[id]?.filter(({ role }) => messageRoles.includes(role)),
    }),
};

it.effect.each([
  ["at work", true],
  ["in the queue", true],
  ["waiting", true],
  ["through", false],
  ["new", false],
  ["deleted", false],
  ["broken", true],
] as const)("a chat that is %s: at work is %s", ([id, isAtWork]) =>
  Effect.gen(function* () {
    expect(yield* (yield* Chats).isAtWork(id)).toBe(isAtWork);
  }).pipe(
    Effect.provide(layerHere),
    // Only these two are asked.
    Effect.provideService(ThreadManagement.ThreadManagementService, threads as never),
  ),
);

it.effect.each([
  ["new", false],
  ["only used by our server", false],
  ["continued by the app", false],
  ["written in on the page", true],
  ["written in by answering a question", true],
  ["written in by an agent of another chat", true],
  ["deleted", false],
  ["broken", true],
] as const)("a chat that is %s: a person wrote is %s", ([id, personWrote]) =>
  Effect.gen(function* () {
    expect(yield* (yield* Chats).personWrote(id)).toBe(personWrote);
  }).pipe(
    Effect.provide(layerHere),
    // Only these two are asked.
    Effect.provideService(ThreadManagement.ThreadManagementService, threads as never),
  ),
);

it.effect("all that a person wrote in a chat is told with its time", () =>
  Effect.gen(function* () {
    const at = (minute: number) => DateTime.makeUnsafe(`2026-12-25T10:0${minute}:00.000Z`);
    const turn = (userMessageId: string, from: number, until: number) => ({
      userMessageId,
      requestedAt: at(from),
      completedAt: at(until),
    });
    const wrote = (minute: number, text: string, more = {}) => ({
      id: `m${minute}`,
      createdBy: "user",
      creationSource: "web",
      createdAt: at(minute),
      text,
      attachments: [],
      ...more,
    });
    const records = {
      runs: [
        turn("drawing:a", 0, 2),
        turn("m3", 3, 4),
        turn("drawing:b", 5, 6),
        turn("m7", 7, 9),
        { id: "turn-back", status: "rolled_back" },
      ],
      messages: [
        wrote(0, "The brief.", { createdBy: "system", creationSource: "server" }),
        wrote(1, "In the first step."),
        wrote(3, "Between them."),
        wrote(6, "In the second step."),
        wrote(7, " No, take Postgres. "),
        wrote(8, "By an agent.", { createdBy: "agent", creationSource: "mcp" }),
        wrote(9, "MySQL", { id: "async-answer:r" }),
        wrote(9, "", { id: "picture" }),
        wrote(9, "Rolled back.", { id: "back", runId: "turn-back" }),
      ],
      runtimeRequests: [
        { kind: "user_input", createdAt: at(1) },
        { kind: "command", createdAt: at(8) },
        { kind: "user_input", createdAt: at(8) },
      ],
    };
    const chat = { getThreadRecords: () => Effect.succeed(records) };
    const said = yield* Effect.flatMap(Chats, (chats) => chats.personSaid("chat")).pipe(
      Effect.provide(layerHere),
      Effect.provideService(ThreadManagement.ThreadManagementService, chat as never),
    );
    expect(said).toEqual([
      { at: "2026-12-25T10:01:00.000Z", text: "In the first step." },
      { at: "2026-12-25T10:03:00.000Z", text: "Between them." },
      { at: "2026-12-25T10:06:00.000Z", text: "In the second step." },
      { at: "2026-12-25T10:07:00.000Z", text: "No, take Postgres." },
      // Nobody can tell what a picture says, and what of a rolled back message still counts.
      { at: "2026-12-25T10:09:00.000Z", text: null },
      { at: "2026-12-25T10:09:00.000Z", text: null },
      // An agent asked. What the person answered cannot always be read.
      { at: "2026-12-25T10:01:00.000Z", text: null },
      { at: "2026-12-25T10:08:00.000Z", text: null },
    ]);
  }),
);

it.live("a person who writes while our server's agent is at work is told from our server", () =>
  Effect.gen(function* () {
    const hasBegun = yield* Deferred.make<void>();
    const goesOn = yield* Deferred.make<void>();
    const waits = () =>
      Deferred.succeed(hasBegun, undefined).pipe(
        Effect.andThen(Deferred.await(goesOn)),
        Effect.as(said),
      );
    yield* withTurns(
      () => [waits],
      Effect.fnUntraced(function* (folder) {
        const threads = yield* ThreadManagement.ThreadManagementService;
        const runner = yield* StepRunner;
        const handle = yield* runner.startStep(step(folder));
        const threadId = ThreadId.make(handle.chatId);
        const personWrote = Effect.flatMap(Chats, (chats) => chats.personWrote(threadId)).pipe(
          Effect.provide(layerHere),
        );
        yield* Deferred.await(hasBegun);
        expect(yield* personWrote).toBe(false);
        const [turn] = (yield* threads.getThreadRecords(threadId, ["runs"])).runs;
        if (turn === undefined) throw new Error("The agent has begun, so there is a turn.");
        yield* threads.dispatch({
          type: "message.dispatch",
          commandId: CommandId.make("by-a-person"),
          messageId: MessageId.make("by-a-person"),
          threadId,
          text: "Also write down what you found.",
          attachments: [],
          // What the page sends to an agent at work, unless the person chose the queue.
          dispatchMode: { type: "steer_active", targetRunId: turn.id },
          createdBy: "user",
          creationSource: "web",
        });
        expect(yield* personWrote).toBe(true);
        yield* Deferred.succeed(goesOn, undefined);
        yield* runner.waitForStep(handle);
        expect(yield* personWrote).toBe(true);
      }),
    );
  }),
);

it.live("what our server itself writes in a chat is not by a person", () =>
  withTurns(
    () => [],
    Effect.fnUntraced(function* (folder) {
      // It writes twice: the brief, and that the result is missing.
      const { handle } = yield* doStep(step(folder));
      const chats = yield* Effect.provide(Chats, layerHere);
      expect(yield* chats.personWrote(handle.chatId)).toBe(false);
    }),
  ),
);
