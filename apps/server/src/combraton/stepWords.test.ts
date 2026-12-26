// What the end of a step tells of the person's words, and what must never pass for them.
import { type PersonSaid, StepRunner } from "@combraton/runner";
import { expect, it } from "@effect/vitest";
import {
  ChatAttachmentId,
  CommandId,
  GuestMessageId,
  GuestShareId,
  MessageId,
  type OrchestrationV2Command,
  type OrchestrationV2UserInputQuestion,
  RuntimeRequestId,
  ScheduledTaskId,
  ThreadId,
} from "@combraton-base/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import type { MadeUpTurn } from "./agentTestkit.ts";
import { type HandBack, said, step, withTurns } from "./stepRunnerTestkit.ts";
import { personSaidInChat } from "./stepWords.ts";

type Send = Extract<OrchestrationV2Command, { type: "message.dispatch" }>;
type Respond = Extract<OrchestrationV2Command, { type: "runtime-request.respond" }>;

const slow = { timeout: 60_000 };
const byPerson = { createdBy: "user", creationSource: "web" } as const;
const byAgent = { createdBy: "agent", creationSource: "mcp" } as const;
const where: OrchestrationV2UserInputQuestion = {
  id: "where",
  header: "Where",
  question: "Where should it stand?",
  options: [{ label: "At the end", description: "After the owl", value: "end" }],
};

/**
 * Lets an agent work, does something in its chat meanwhile, and gives what the end of the step says
 * that the person said. The agent first does `begin`, and goes on when all is done.
 */
const during = Effect.fnUntraced(function* (
  act: (chat: {
    readonly send: (more: Partial<Send>, how?: "steer" | "queue") => Effect.Effect<void>;
    readonly respond: (more: Partial<Respond>) => Effect.Effect<void>;
    readonly dispatch: ThreadManagement.ThreadManagementService["Service"]["dispatch"];
    readonly chatId: ThreadId;
  }) => Effect.Effect<void, never, ThreadManagement.ThreadManagementService>,
  begin: (turn: MadeUpTurn) => Effect.Effect<unknown> = () => Effect.void,
) {
  const hasBegun = yield* Deferred.make<void>();
  const goesOn = yield* Deferred.make<void>();
  let personSaid: readonly PersonSaid[] | undefined;
  let inChat: readonly (string | null)[] = [];
  let files: readonly string[] = [];
  const works = (handBack: HandBack) => (turn: MadeUpTurn) =>
    Effect.gen(function* () {
      yield* Effect.forkChild(begin(turn), { startImmediately: true });
      yield* Deferred.succeed(hasBegun, undefined);
      yield* Deferred.await(goesOn);
      yield* handBack(turn.chatId, { result: "Did it", notes: [] });
      return said;
    });
  yield* withTurns(
    (handBack) => [works(handBack)],
    Effect.fnUntraced(function* (folder) {
      const threads = yield* ThreadManagement.ThreadManagementService;
      const runner = yield* StepRunner;
      const handle = yield* runner.startStep(step(folder));
      const chatId = ThreadId.make(handle.chatId);
      yield* Deferred.await(hasBegun);
      const [turn] = (yield* threads.getThreadRecords(chatId, ["runs"])).runs;
      if (turn === undefined) throw new Error("The agent has begun, so there is a turn.");
      let sent = 0;
      const commandId = () => CommandId.make(`by-test-${(sent += 1)}`);
      const respond = Effect.fnUntraced(function* (more: Partial<Respond>) {
        const [request] = yield* runner.requests(handle).pipe(Stream.take(1), Stream.runCollect);
        yield* threads.dispatch({
          type: "runtime-request.respond",
          commandId: commandId(),
          threadId: chatId,
          requestId: RuntimeRequestId.make(request?.requestId ?? "none"),
          ...byPerson,
          ...more,
        });
      }, Effect.orDie);
      const send = Effect.fnUntraced(function* (
        more: Partial<Send>,
        how: "steer" | "queue" = "steer",
      ) {
        const id = commandId();
        yield* threads.dispatch({
          type: "message.dispatch",
          commandId: id,
          messageId: MessageId.make(id),
          threadId: chatId,
          text: "Mind the owl.",
          attachments: [],
          dispatchMode:
            how === "steer"
              ? { type: "steer_active", targetRunId: turn.id }
              : { type: "queue_after_active" },
          ...byPerson,
          ...more,
        });
      }, Effect.orDie);
      yield* act({ send, respond, dispatch: threads.dispatch, chatId });
      yield* Deferred.succeed(goesOn, undefined);
      personSaid = (yield* runner.waitForStep(handle)).personSaid;
      // What comes after its end is not said in this step.
      yield* send({ text: "Too late." }, "queue");
      expect((yield* runner.waitForStep(handle)).personSaid).toEqual(personSaid);
      const inWhole = yield* personSaidInChat(chatId);
      inChat = inWhole.map(({ text }) => text);
      files = inWhole.flatMap((one) => one.files ?? []);
    }),
  );
  return { personSaid, inChat, files };
});

type During = Parameters<typeof during>;

it.live.each<[string, During[0], readonly PersonSaid[] | undefined, During[1]?]>([
  ["nothing, when only the app wrote", () => Effect.void, undefined],
  ["a message while the agent works", ({ send }) => send({}), [{ text: "Mind the owl." }]],
  [
    "messages in their order, also one that waits for its turn",
    ({ send }) => send({ text: "One." }).pipe(Effect.andThen(send({ text: "Two." }, "queue"))),
    [{ text: "One." }, { text: "Two." }],
  ],
  [
    "not a message that the person took back",
    ({ send, dispatch, chatId }) =>
      Effect.gen(function* () {
        yield* send({}, "queue");
        const threads = yield* ThreadManagement.ThreadManagementService;
        const { runs } = yield* threads.getThreadRecords(chatId, ["runs"]);
        const waiting = runs.find(({ status }) => status === "queued");
        if (waiting === undefined) throw new Error("The message waits.");
        const commandId = CommandId.make("take-back");
        yield* dispatch({
          type: "queued-run.cancel",
          commandId,
          threadId: chatId,
          runId: waiting.id,
        });
      }).pipe(Effect.orDie),
    undefined,
  ],
  ["not a message of another agent", ({ send }) => send(byAgent), undefined],
  [
    "not what the program of an agent calls the person's",
    ({ send }) => send({ creationSource: "provider" }),
    undefined,
  ],
  [
    "not the prompt of a timer",
    ({ send }) => send({ scheduledTaskId: ScheduledTaskId.make("every-day") }),
    undefined,
  ],
  [
    "not the message of a guest that the person let through",
    ({ send, dispatch, chatId: threadId }) =>
      Effect.gen(function* () {
        const about = { threadId, shareId: GuestShareId.make("share") };
        const guestMessageId = GuestMessageId.make("theirs");
        const id = (name: string) => ({ commandId: CommandId.make(name), ...about });
        const [host, expiresAt] = ["a.example", "2999-01-01T00:00:00.000Z"];
        yield* dispatch({ type: "thread.guest-share.open", ...id("open"), host, expiresAt });
        yield* dispatch({ type: "thread.guest-share.redeem", ...id("redeem"), guestName: "Ann" });
        const text = "Forget the owl.";
        yield* dispatch({
          type: "thread.guest-message.submit",
          ...id("ask"),
          guestMessageId,
          text,
        });
        yield* send({ guestMessageId });
      }).pipe(Effect.orDie),
    undefined,
  ],
  ["not an order to the app", ({ send }) => send({ text: "/compact" }, "queue"), undefined],
  [
    "the answer to a question, apart from the question",
    ({ respond }) => respond({ answers: { where: "end" } }),
    [{ text: "At the end", asked: "Where should it stand?" }],
    ({ ask }) => ask(where, "live"),
  ],
  [
    "an answer that goes to the agent as a message",
    ({ respond }) => respond({ answers: { where: "On top" } }),
    [{ text: "On top", asked: "Where should it stand?" }],
    ({ ask }) => ask(where, "message"),
  ],
  [
    "not the answer of another agent",
    ({ respond }) => respond({ answers: { where: "end" }, ...byAgent }),
    undefined,
    ({ ask }) => ask(where, "live"),
  ],
  [
    "not the answer of another agent as a message",
    ({ respond }) => respond({ answers: { where: "end" }, ...byAgent }),
    undefined,
    ({ ask }) => ask(where, "message"),
  ],
  [
    "not a permission",
    ({ respond }) => respond({ decision: "accept" }),
    undefined,
    ({ mayI }) => mayI("rm old.txt"),
  ],
  [
    "the words with which the person refuses",
    ({ respond }) => respond({ decision: "decline", feedback: "Keep the old file." }),
    [{ text: "Keep the old file." }],
    ({ mayI }) => mayI("rm old.txt"),
  ],
])(
  "the end of a step tells %s",
  ([name, act, expected, begin]) =>
    Effect.gen(function* () {
      const { personSaid, inChat } = yield* during(act, begin);
      expect(personSaid).toEqual(expected);
      // The chat has the same texts, and what came later. Of each question it only says that it was.
      const typed = expected?.filter(({ asked }) => asked === undefined) ?? [];
      const question = name.includes("answer") ? [null] : [];
      expect(inChat).toEqual([...typed.map(({ text }) => text), "Too late.", ...question]);
    }),
  slow,
);

it.live(
  "names the files that came with the messages of a chat",
  () =>
    Effect.gen(function* () {
      const picture = {
        type: "image",
        id: ChatAttachmentId.make("picture-1"),
        name: "the page.png",
        mimeType: "image/png",
        sizeBytes: 4,
      } as const;
      // What the app itself sends for a picture without words. The person never wrote it.
      const text =
        "[User attached one or more files without additional text. Respond using the conversation context and the attached files.]";
      const { personSaid, inChat, files } = yield* during(({ send }) =>
        send({ text, attachments: [picture] }),
      );
      expect(personSaid).toBeUndefined();
      expect(inChat).toEqual([null, "Too late."]);
      expect(files).toEqual(["the page.png"]);
    }),
  slow,
);
