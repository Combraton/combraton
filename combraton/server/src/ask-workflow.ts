// The person asks about a whole workflow. What they write here is told to no step: it is no answer,
// no permission and nothing to remember.
import { type AgentId, agentNames, effortName } from "@combraton/drawing";
import { CallError, type CallInput } from "@combraton/drawing/views";
import { withDrawingCame } from "@combraton/drawing/workflow-chat";
import * as Effect from "effect/Effect";
import * as SecureRandom from "effect/crypto/SecureRandom";

import { Chats } from "./chats.ts";
import { wordsForAgent } from "./draw.ts";
import { fromRunner, notNow, wrongInput } from "./errors.ts";
import { Live } from "./live.ts";
import { nameOfModel } from "./models.ts";
import { ReadyAgents } from "./ready-agents.ts";
import type { WorkflowChat, WorkRecord } from "./records.ts";
import { Store } from "./store.ts";
import { type WhoAnswers, WorkflowChats } from "./workflow-chats.ts";
import { copyFor, WorkflowCopies } from "./workflow-copies.ts";
import { firstMessage } from "./workflow-prompt.ts";

const cannotAnswer = (message: string, nextAction: string) =>
  new CallError({ reason: "agentFailed", message, nextAction });

// The servers and hooks that the person gave Gemini start with it, and nothing here can stop them.
const answers = (agent: AgentId): boolean => agent !== "gemini";

/** The agent that the person chose, when it can work now with this model and this effort. */
const chosen = Effect.fnUntraced(function* (projectId: string, by: WhoAnswers) {
  const { list, offers, worksWith } = yield* ReadyAgents;
  if (!answers(by.agent)) {
    const message = `${agentNames[by.agent]} cannot answer here yet. Nobody has checked that it only reads.`;
    return yield* cannotAnswer(message, "Choose Claude Code, Codex or MiniMax.");
  }
  if (!(yield* list).includes(by.agent)) {
    const message = `${agentNames[by.agent]} is not ready.`;
    return yield* cannotAnswer(message, "Sign in to it in the settings, or choose another one.");
  }
  if (by.model !== null && !(yield* offers(by.agent, by.model))) {
    const message = `${yield* nameOfModel(by.model)} is not offered any more.`;
    return yield* cannotAnswer(message, "Choose another model.");
  }
  if (by.effort !== undefined) {
    const { agent, effort } = by;
    const gets = yield* worksWith({ projectId, agent, model: by.model ?? undefined, effort });
    // Left out by the app without a word, and the person would think that they got it.
    if (gets !== null && gets.effort !== effort) {
      const message = `This model does not offer the effort “${effortName(effort)}”.`;
      return yield* cannotAnswer(message, "Choose another effort.");
    }
  }
  return by;
});

/** The agent that drew here with its model, or the first one that is ready and can answer. */
const usualFor = Effect.fnUntraced(function* ({ byAgent }: WorkRecord) {
  const { list, offers } = yield* ReadyAgents;
  const ready = (yield* list).filter(answers);
  if (byAgent !== null && ready.includes(byAgent.agent)) {
    const { agent, model } = byAgent;
    const isOffered = model !== null && (yield* offers(agent, model));
    return { agent, model: isOffered ? model : null };
  }
  const [agent] = ready;
  if (agent !== undefined) return { agent, model: null };
  return yield* cannotAnswer(
    "No agent that can answer here is ready.",
    "Sign in to Claude Code, Codex or MiniMax in the settings.",
  );
});

/**
 * Has the copy ready and saves it with its time and its chat. Both at once, also when the page goes
 * away: the next question would give a copy without a time a later one.
 */
const readyCopy = Effect.fnUntraced(function* (
  work: WorkRecord,
  chat: Pick<WorkflowChat, "chatId" | "lacksDrawing">,
) {
  const { chatId, lacksDrawing } = chat;
  const workflowChat = {
    chatId,
    ...(lacksDrawing && { lacksDrawing }),
    ...(yield* copyFor(work)),
  };
  const { changeWork } = yield* Store;
  const saved = yield* changeWork(work.workId, (now) => Effect.succeed({ ...now, workflowChat }));
  return { saved, folder: workflowChat.folder };
}, Effect.uninterruptible);

interface Question {
  readonly questionId: string;
  readonly words: string;
  readonly by: WhoAnswers | null;
}

const newId = Effect.flatMap(SecureRandom.SecureRandom, ({ uuidV4 }) => uuidV4());

/** Begins the chat. Its id is saved before, so that a chat that is there is always known. */
const begin = Effect.fnUntraced(function* (work: WorkRecord, { questionId, words, by }: Question) {
  const { workId, projectId, title } = work;
  const chats = yield* WorkflowChats;
  const who = by ?? (yield* usualFor(work));
  const chatId = chats.idOf(yield* newId);
  const { saved, folder } = yield* readyCopy(work, {
    chatId,
    ...(work.workflow === null && { lacksDrawing: true }),
  });
  const text = firstMessage(saved, yield* (yield* Store).runsOf(workId), words);
  yield* chats
    .begin({ ...who, chatId, questionId, projectId, folder, title: `About: ${title}`, text })
    .pipe(Effect.catch(fromRunner));
  yield* (yield* Live).refresh(workId);
  return chatId;
});

/** Writes on in the chat. An agent that began before the drawing is told once that it came. */
const writeOn = Effect.fnUntraced(function* (
  work: WorkRecord,
  chat: WorkflowChat,
  { questionId, words, by }: Question,
) {
  const { saved } = yield* readyCopy(work, chat);
  const { lacksDrawing, ...told } = saved.workflowChat ?? chat;
  const isNews = lacksDrawing === true && saved.workflow !== null;
  const { write } = yield* WorkflowChats;
  const text = isNews ? withDrawingCame(words) : words;
  yield* write({ chatId: chat.chatId, questionId, text, by }).pipe(Effect.catch(fromRunner));
  if (!isNews) return;
  yield* (yield* Store).changeWork(work.workId, (now) =>
    Effect.succeed({ ...now, workflowChat: told }),
  );
});

/** The chat of this work, or `null` when it has none or its chat was deleted. */
const chatNow = Effect.fnUntraced(function* ({ workflowChat: chat }: WorkRecord) {
  if (chat === null) return null;
  const name = yield* (yield* Chats).nameOf(chat.chatId).pipe(Effect.catch(fromRunner));
  return name === null ? null : chat;
});

/**
 * Writes the person's words into the chat about a workflow, and makes that chat when there is none. The
 * page sends a question again when it lost the answer to it. One that is there is not written again.
 */
export const askWorkflow = Effect.fn("askWorkflow")(function* (input: CallInput<"askWorkflow">) {
  const { workId, questionId = yield* newId } = input;
  const words = yield* wordsForAgent(input.words);
  if (words === "") return yield* wrongInput("Nothing is asked yet.", "Write your question first.");
  const ask = Effect.gen(function* () {
    const work = yield* (yield* Store).work(workId);
    const chat = yield* chatNow(work);
    if (chat !== null) {
      const { chatId } = chat;
      const { has } = yield* WorkflowChats;
      if (yield* has({ chatId, questionId }).pipe(Effect.catch(fromRunner))) {
        // The first try can have been cut off before the pages were told of its new chat.
        yield* (yield* Live).refresh(workId);
        return { chatId, wasThere: true as const };
      }
    }
    if (work.archived) {
      return yield* notNow("This work is in the archive.", "Unarchive it first.");
    }
    const by = input.by === null ? null : yield* chosen(work.projectId, input.by);
    if (chat === null) return { chatId: yield* begin(work, { questionId, words, by }) };
    yield* writeOn(work, chat, { questionId, words, by });
    return { chatId: chat.chatId };
  });
  // Not in the row of the runs: a copy of a large project takes long, and an answer must not wait.
  return yield* (yield* WorkflowCopies).oneByOne(workId)(ask);
});
