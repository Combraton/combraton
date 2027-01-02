// One chat for the whole workflow: when it is made, where it works, and who answers in it.
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as SqlClient from "effect/sql/SqlClient";
import * as NodeServices from "@effect/platform-node/NodeServices";

import { type Handlers, migrations } from "../src/index.ts";
import { end, mysql, run, told, desk } from "./desk.ts";
import { ask, byClaude, good, isDrawn, rowOf, says } from "./drawing-agents.ts";
import { asks, ended, started } from "./examples.ts";
import {
  createWork,
  goal,
  layerDatabase,
  makeTestPlace,
  projectId,
  pushAll,
  startWork,
  watchUntil,
} from "./testkit.ts";
import { untilGone } from "./until-gone.ts";

const words = "Why did the review send it back?";
const seen = (server: Handlers, workId: string) => watchUntil(server, workId, () => true);
const inFiles = Effect.provide(NodeServices.layer);

describe("the chat about a whole workflow", () => {
  it.live("is made at the first words, in a copy, and stays the same one after that", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { talk } = place.agents;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* createWork(server);
          expect(yield* seen(server, workId)).not.toHaveProperty("workflowChatId");

          const { chatId } = yield* server.askWorkflow({ workId, words: ` ${words} `, by: null });
          expect(chatId).toMatch(/^workflow-chat:[0-9a-f-]{36}$/);
          expect(yield* seen(server, workId)).toMatchObject({ workflowChatId: chatId });
          const [begun] = talk.begun;
          expect(begun).toMatchObject({ chatId, projectId, agent: "claude", model: null });
          expect(begun?.title).toBe("About: Mend the login");
          expect(begun?.folder).not.toBe(place.project);
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const copied = yield* fs.readDirectory(begun?.folder ?? "");
          expect(copied).toContain("login.ts");
          // The person allowed it for the runs, and this chat runs nothing.
          expect(copied).not.toContain(".env");
          expect(yield* fs.exists(path.join(place.project, ".env"))).toBe(true);

          const again = yield* server.askWorkflow({ workId, words: "And now?", by: null });
          expect(again).toEqual({ chatId });
          expect(talk.begun).toHaveLength(1);
          expect(talk.written).toMatchObject([{ chatId, text: "And now?", by: null }]);
        }),
      );
    }).pipe(Effect.scoped, inFiles),
  );

  it.live(
    "begins with the goal, the steps and their states, and the person's words at the end",
    () =>
      Effect.gen(function* () {
        const place = yield* makeTestPlace;
        yield* place.whileOpen(
          Effect.fnUntraced(function* (server) {
            const { workId, runId } = yield* startWork(server);
            yield* pushAll(place, runId, [started("build"), ended("build"), started("review")]);
            yield* watchUntil(server, workId, ({ runs }) => runs[0]?.steps[1]?.state === "working");
            yield* server.askWorkflow({ workId, words, by: null });
          }),
        );
        const text = place.agents.talk.begun[0]?.text ?? "";
        expect(text).toContain(`> ${goal}`);
        expect(text).toContain('- build: "Mend the login", by Codex, done');
        expect(text).toContain('- review: "Review the change", by Claude Code, working');
        expect(text).toContain('- tests: "Login tests", a command, waiting');
        expect(text).toContain('- decide: "Your decision", a question to the person, waiting');
        expect(text.endsWith(`\n# What the person writes\n\n${words}`)).toBe(true);
        expect(text.length).toBeLessThan(4000);
      }).pipe(Effect.scoped),
  );

  it.live("is in no list of chats, but is known as one that is not the person's own", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* createWork(server);
          const { chatId } = yield* server.askWorkflow({ workId, words, by: null });
          expect(yield* rowOf(server)).toMatchObject({ chats: [], heldChatIds: [chatId] });
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("is still there after a restart, and a new one takes the place of a deleted one", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { talk, chatNames } = place.agents;
      const first = yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* createWork(server);
          return { workId, ...(yield* server.askWorkflow({ workId, words, by: null })) };
        }),
      );
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId, chatId } = first;
          expect(yield* seen(server, workId)).toMatchObject({ workflowChatId: chatId });
          expect(yield* server.askWorkflow({ workId, words, by: null })).toEqual({ chatId });
          chatNames.delete(chatId);
          const next = yield* server.askWorkflow({ workId, words, by: null });
          expect(next.chatId).not.toBe(chatId);
          expect(yield* seen(server, workId)).toMatchObject({ workflowChatId: next.chatId });
        }),
      );
      expect(talk.begun).toHaveLength(2);
    }).pipe(Effect.scoped),
  );

  it.live("can be made for work that was saved before there were such chats", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const older = Object.fromEntries(
        Object.entries(migrations).filter(([name]) => name < "0011"),
      );
      const at = "2026-12-24T09:00:00.000Z";
      yield* Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const work = { work_id: "old", project_id: projectId, goal, title: "Mend the login" };
        const rest = {
          origin_json: '{"kind":"person"}',
          drawing_state: "draft",
          values_json: "{}",
        };
        const times = { sent_back: 0, archived: 0, created_at: at, updated_at: at };
        yield* sql`INSERT INTO works ${sql.insert({ ...work, ...rest, ...times })}`;
      }).pipe(Effect.provide(Layer.fresh(layerDatabase(place.database, older))));
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const before = yield* seen(server, "old");
          expect(before).toMatchObject({ goal, title: "Mend the login" });
          expect(before).not.toHaveProperty("workflowChatId");
          yield* server.askWorkflow({ workId: "old", words, by: null });
        }),
      );
      expect(place.agents.talk.begun).toHaveLength(1);
    }).pipe(Effect.scoped),
  );
});

describe("the agent of the chat about a workflow", () => {
  it.live("is the one that drew, with its model, and another one when the person says so", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { talk } = place.agents;
      place.agents.answer = () => Effect.succeed(says(good));
      const codex = { agent: "codex", model: "gpt-6-luna" } as const;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* ask(server);
          yield* watchUntil(server, workId, isDrawn);
          const { chatId } = yield* server.askWorkflow({ workId, words, by: null });
          expect(talk.begun[0]).toMatchObject({ agent: "claude", model: "claude-haiku-5-5" });
          yield* server.askWorkflow({ workId, words, by: codex });
          expect(talk.written).toMatchObject([{ chatId, text: words, by: codex }]);

          const other = yield* createWork(server);
          yield* server.askWorkflow({ workId: other.workId, words, by: codex });
          expect(talk.begun[1]).toMatchObject(codex);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live(
    "is another one when the one that drew is not ready, and its usual model when that is gone",
    () =>
      Effect.gen(function* () {
        const place = yield* makeTestPlace;
        const { talk } = place.agents;
        place.agents.answer = () => Effect.succeed(says(good));
        yield* place.whileOpen(
          Effect.fnUntraced(function* (server) {
            const { workId } = yield* ask(server, byClaude);
            yield* watchUntil(server, workId, isDrawn);
            place.agents.goneModel = "claude-haiku-5-5";
            yield* server.askWorkflow({ workId, words, by: null });
            expect(talk.begun[0]).toMatchObject({ agent: "claude", model: null });

            const { workId: next } = yield* ask(server, {
              ...byClaude,
              model: null,
            } as typeof byClaude);
            yield* watchUntil(server, next, isDrawn);
            place.agents.ready = ["codex"];
            yield* server.askWorkflow({ workId: next, words, by: null });
            expect(talk.begun[1]).toMatchObject({ agent: "codex", model: null });

            const by = { agent: "claude", model: null } as const;
            const refused = yield* Effect.flip(server.askWorkflow({ workId, words, by }));
            expect(refused.message).toBe("Claude Code is not ready.");
            place.agents.ready = [];
            const third = yield* createWork(server);
            const nobody = yield* Effect.flip(
              server.askWorkflow({ workId: third.workId, words, by: null }),
            );
            expect(nobody.message).toBe("No agent that can answer here is ready.");
          }),
        );
      }).pipe(Effect.scoped),
  );
});

describe("what the person writes about a workflow", () => {
  it.live("can be written while it is drawn, during a run, at a question and after the end", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { talk } = place.agents;
      place.agents.answer = () => Effect.never;
      const later = yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const drawing = yield* ask(server);
          yield* server.askWorkflow({ workId: drawing.workId, words, by: null });
          expect(talk.begun[0]?.text).toContain("Claude Code is drawing.");

          const { workId, runId } = yield* startWork(server);
          const { chatId } = yield* server.askWorkflow({ workId, words, by: null });
          yield* pushAll(place, runId, [started("decide"), asks]);
          yield* watchUntil(server, workId, ({ state }) => state === "needsYou");
          yield* server.askWorkflow({ workId, words, by: null });
          yield* pushAll(place, runId, [{ type: "finished" }]);
          yield* watchUntil(server, workId, ({ state }) => state === "done");
          yield* server.askWorkflow({ workId, words, by: null });
          return { chatId };
        }),
      );
      expect(talk.written.map(({ chatId }) => chatId)).toEqual([later.chatId, later.chatId]);
    }).pipe(Effect.scoped),
  );

  it.live("counts nowhere as words for a step or for the memory", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const talks = Effect.fnUntraced(function* (withChat: boolean) {
        return yield* place.whileOpen(
          Effect.fnUntraced(function* (server) {
            const at = yield* desk(place, server);
            const runId = yield* run(at);
            if (withChat) {
              const { chatId } = yield* server.askWorkflow({ workId: at.workId, words, by: null });
              // If anybody asked for the words in it, nothing here would be sure any more.
              place.agents.personSaid.set(chatId, null);
            }
            yield* end(at, runId);
            return yield* told(at);
          }),
        );
      });
      expect(yield* talks(true)).toEqual([mysql]);
      const orders = JSON.stringify(yield* place.runner.orders);
      expect(orders).not.toContain(words);
    }).pipe(Effect.scoped),
  );

  it.live("is refused when it is empty or too long, and in the archive, where the copy goes", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const fs = yield* FileSystem.FileSystem;
      const { talk } = place.agents;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* createWork(server);
          const say = (text: string) => server.askWorkflow({ workId, words: text, by: null });
          expect((yield* Effect.flip(say(" "))).message).toBe("Nothing is asked yet.");
          expect((yield* Effect.flip(say("x".repeat(20_001)))).reason).toBe("wrongInput");
          expect(talk.begun).toEqual([]);

          const { chatId } = yield* say(words);
          const folder = talk.begun[0]?.folder ?? "";
          yield* server.archiveWork({ workId, archived: true });
          yield* untilGone(folder);
          expect((yield* Effect.flip(say(words))).message).toBe("This work is in the archive.");

          yield* server.archiveWork({ workId, archived: false });
          expect(yield* say(words)).toEqual({ chatId });
          expect(yield* fs.exists(folder)).toBe(true);
        }),
      );
    }).pipe(Effect.scoped, inFiles),
  );
});
