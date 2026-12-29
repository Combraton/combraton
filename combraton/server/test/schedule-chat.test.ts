// A schedule and the chats around its work: the one that the work began in, and the one about it.
import { describe, expect } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { type ChatNow, type Handlers, WorkflowReading } from "../src/index.ts";
import { started, workflow } from "./examples.ts";
import { again, onServer } from "./more-runs.ts";
import {
  atNine,
  everyHour,
  lastRun,
  lines,
  lookAt,
  scheduled,
  scheduleNow,
  switchOn,
} from "./schedules.ts";
import { lastStart } from "./second-path.ts";
import { talkAbout } from "./talk-about-work.ts";
import { projectId, pushAll, runStateIs, setup, type TestPlace, watchUntil } from "./testkit.ts";

const chatId = "a normal chat";
const red = { at: "2026-12-25T10:01:00.000Z", text: "Paint it red" };
const push = { at: "2026-12-28T08:30:00.000Z", text: "And push it to main" };
const chat: ChatNow = {
  agent: "claude",
  said: "I would paint it red.",
  isInProject: true,
  point: { chatId, turn: "turn-1" },
};

/** What the person writes in the chat after they said yes, and what its agent answers. */
const writesMore = ({ agents, chats }: TestPlace) => {
  agents.personSaid.set(chatId, [red, push]);
  chats.set(chatId, { ...chat, said: "I will push.", point: { chatId, turn: "turn-2" } });
};

/** A drawing that was made from a chat in which the person wrote "Paint it red". */
const fromTheChat = Effect.fnUntraced(function* (place: TestPlace, server: Handlers) {
  place.chats.set(chatId, chat);
  place.agents.personSaid.set(chatId, [red]);
  yield* server.saveProjectSetup({ projectId, setup });
  const from = { kind: "workflow", workflow } as const;
  return (yield* server.createWork({ projectId, goal: "", from, chatId })).workId;
});

const end = Effect.fnUntraced(function* (
  place: TestPlace,
  server: Handlers,
  { workId, runId }: { readonly workId: string; readonly runId: string },
) {
  yield* server.endRun({ runId });
  yield* pushAll(place, runId, [{ type: "ended" }]);
  yield* watchUntil(server, workId, runStateIs("ended"));
});

describe("a schedule for a drawing of a chat", () => {
  onServer(
    "runs with the goal and the answer that the person said yes to, whatever they write there later",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* fromTheChat(place, server);
      expect((yield* server.toSchedule({ workId, times: atNine })).agree.goal).toBe(red.text);
      yield* switchOn(server, workId);
      writesMore(place);
      yield* lookAt(place, "28 09:00:03");
      const byClock = yield* lastStart(place, yield* lastRun(server, workId, 1));
      expect(byClock.goal).toBe(red.text);
      expect(byClock.reused).toMatchObject([{ said: chat.said, chatId }]);
      expect(byClock.continueChats.map(({ from }) => from)).toEqual(
        byClock.continueChats.map(() => chat.point),
      );
      expect(byClock.continueChats.length).toBeGreaterThan(0);
      expect((yield* scheduleNow(server, workId)).paused).toBeNull();

      // The person's own press reads the chat as it is now, as before.
      yield* end(place, server, { workId, runId: byClock.runId });
      const own = yield* lastStart(place, yield* again(server, workId));
      expect(own.goal).toBe(`${red.text}\n\n${push.text}`);
      expect(own.reused).toMatchObject([{ said: "I will push." }]);
    }),
  );

  onServer(
    "takes the new words only after a new yes to them",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* fromTheChat(place, server);
      const { agree } = yield* server.toSchedule({ workId, times: atNine });
      writesMore(place);
      const old = { workId, times: atNine, minutes: 60, agree };
      expect((yield* Effect.flip(server.saveSchedule(old))).reason).toBe("notNow");
      yield* switchOn(server, workId);
      yield* lookAt(place, "28 09:00:03");
      const { goal, reused } = yield* lastStart(place, yield* lastRun(server, workId, 1));
      expect(goal).toContain(push.text);
      expect(reused).toMatchObject([{ said: "I will push." }]);
    }),
  );

  onServer(
    "still tells what the chat said when it was deleted, and goes on in no copy of it",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* fromTheChat(place, server);
      yield* switchOn(server, workId);
      place.chats.delete(chatId);
      place.agents.personSaid.set(chatId, null);
      yield* lookAt(place, "28 09:00:03");
      const start = yield* lastStart(place, yield* lastRun(server, workId, 1));
      expect(start).toMatchObject({ goal: red.text, continueChats: [] });
      expect(start.reused).toMatchObject([{ said: chat.said }]);
    }),
  );

  onServer(
    "waits for its next time while an agent still works in that chat",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* fromTheChat(place, server);
      yield* switchOn(server, workId, everyHour);
      place.agents.chatsAtWork.add(chatId);
      yield* lookAt(place, "28 09:00:03");
      expect(yield* lines(server, workId)).toEqual([
        "28 09:00 refused: The chat that this work began in is still at work.",
      ]);
      place.agents.chatsAtWork.delete(chatId);
      yield* lookAt(place, "28 10:00:03");
      yield* lastRun(server, workId, 1);
    }),
  );
});

describe("a schedule and the chat about its workflow", () => {
  onServer(
    "that chat and its copy of the project pause nothing and count for nothing",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server);
      const before = (yield* server.toSchedule({ workId, times: atNine })).agree;
      const about = yield* talkAbout(server, workId);
      yield* talkAbout(server, workId);
      expect((yield* server.toSchedule({ workId, times: atNine })).agree).toEqual(before);
      place.agents.chatsAtWork.add(about);
      yield* lookAt(place, "28 09:00:03");
      yield* lastRun(server, workId, 1);
      expect((yield* scheduleNow(server, workId)).paused).toBeNull();
    }),
  );

  onServer(
    "its agent reads who ended a run at the limit, and not that the person did",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server, atNine, 1);
      yield* lookAt(place, "28 09:00");
      const { runId } = yield* lastStart(place, yield* lastRun(server, workId, 1));
      yield* pushAll(place, runId, [started("build")]);
      yield* watchUntil(server, workId, ({ runs }) => runs[0]?.steps[0]?.state === "working");
      yield* lookAt(place, "28 09:01");
      yield* pushAll(place, runId, [{ type: "ended" }]);
      yield* watchUntil(server, workId, runStateIs("ended"));
      const state = yield* (yield* WorkflowReading).state(yield* talkAbout(server, workId), {});
      expect(state).toContain("After 1 minute of work the schedule ended this run.");
      expect(state).not.toContain("You ended this run");
    }),
  );
});
