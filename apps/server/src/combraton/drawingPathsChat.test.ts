// A piece of work that began in a normal chat: the chat is its first step, and nobody writes into it.
import type { FakeAgent } from "@combraton/runner/testing";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import {
  agentStep,
  cards,
  checkStep,
  isOver,
  makePlace,
  onThisComputer,
  type OpenApp,
  reviewStep,
  startWork,
  theChat,
  writes,
} from "./drawingPathsTestkit.ts";
import { read, readProject, write } from "./folderTestkit.ts";

const slow = 60_000;
const steps = [
  agentStep("chat"),
  agentStep("build", { after: ["chat"] }),
  checkStep("check", "built é.txt", ["build"]),
];
const agents = { "The build": writes("built é.txt", () => "large") };
const chat = {
  agent: "claude",
  said: "We sort by date.\n\nThe newest one first.",
  isInProject: true,
  point: { chatId: theChat },
} as const;

/** Starts a piece of work from the chat and waits for its end. */
const run = Effect.fnUntraced(function* (app: OpenApp, ...work: [typeof steps, ...unknown[]]) {
  const { workId, runId } = yield* startWork(app, work[0], [], theChat);
  return { workId, runId, end: yield* app.until(workId, "first", isOver) };
});

describe("a chat", () => {
  it.live(
    "is the first step, done, and the next one goes on in a copy of it",
    () =>
      Effect.gen(function* () {
        const { project, told, chats, open } = yield* makePlace(agents);
        write(project.folder, "made in the chat é.txt", "by the chat\n");
        const mine = yield* readProject(project.folder);
        chats.set(theChat, chat);
        yield* open((app) =>
          Effect.gen(function* () {
            const { server, until } = app;
            const { workId, runId, end } = yield* run(app, steps);
            expect(cards(end)).toEqual([
              "chat taken done: We sort by date.",
              "build done: Wrote large",
              "check done: The command passed.",
            ]);
            const [build] = told;
            expect(told).toHaveLength(1);
            expect(build?.brief).toContain("The newest one first.");
            expect(build?.chatId).toBeDefined();
            expect(build?.chatId).not.toBe(theChat);
            expect(read(build?.folder ?? "", "made in the chat é.txt")).toBe("by the chat\n");

            const redo = { runId, stepId: "chat", kind: "redo", note: "", by: null } as const;
            const refused = yield* Effect.flip(server.branchFrom(redo));
            expect(refused.message).toContain("This step is your own chat");
            yield* server.branchFrom({ ...redo, kind: "branch", note: "Oldest first." });
            const second = yield* until(workId, "second", isOver);
            expect(cards(second)[0]).toBe("chat taken done: We sort by date.");
            expect(told[1]?.chatId).not.toBe(build?.chatId);
            expect(told[1]?.chatId).not.toBe(theChat);
            expect(told[1]?.brief).toContain("Oldest first.");
            expect(read(told[1]?.folder ?? "", "made in the chat é.txt")).toBe("by the chat\n");
          }),
        );
        expect(yield* readProject(project.folder)).toEqual(mine);
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "gives another agent its last answer as text",
    () =>
      Effect.gen(function* () {
        const review: FakeAgent = () => Effect.succeed({ result: "Good", verdict: "approved" });
        const { told, chats, open } = yield* makePlace({ "The review": review });
        chats.set(theChat, chat);
        yield* open((app) =>
          Effect.gen(function* () {
            const { end } = yield* run(app, [agentStep("chat"), reviewStep("review", ["chat"])]);
            expect(end.state).toBe("done");
            expect(told[0]).toMatchObject({ agent: "codex" });
            expect(told[0]?.chatId).toBeUndefined();
            expect(told[0]?.brief).toContain("We sort by date.");
          }),
        );
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "that is at work or has a folder of its own is refused, and a deleted one is just a step",
    () =>
      Effect.gen(function* () {
        const { told, chats, chatsAtWork, open } = yield* makePlace(agents);
        yield* open((app) =>
          Effect.gen(function* () {
            chats.set(theChat, chat);
            chatsAtWork.add(theChat);
            const busy = yield* Effect.flip(startWork(app, steps, [], theChat));
            expect(busy.message).toBe("The chat that this work began in is still at work.");
            chatsAtWork.clear();
            chats.set(theChat, { ...chat, isInProject: false });
            const apart = yield* Effect.flip(startWork(app, steps, [], theChat));
            expect(apart.message).toContain("has a folder of its own");
            expect(told).toEqual([]);
            chats.clear();
            const { end } = yield* run(app, steps);
            expect(cards(end)[0]).toBe("chat done: Did The chat");
          }),
        );
      }).pipe(onThisComputer),
    slow,
  );
});
