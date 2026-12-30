// How much the agent in the chat about a workflow is given of a long run: 20 steps with long chats.
import type { Step, Workflow } from "@combraton/drawing";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { type ChatEntry, WorkflowReading } from "../src/index.ts";
import { layerStore, Store } from "../src/store.ts";
import { ended, runRecord, started, workflow } from "./examples.ts";
import {
  createWork,
  layerDatabase,
  makeTestPlace,
  nowHas,
  pushAll,
  type TestPlace,
  watchUntil,
} from "./testkit.ts";

const names = Array.from({ length: 20 }, (_, index) => `step-${index + 1}`);
const paragraph =
  "I looked at the next file, changed what the brief asks for, and ran it once more. ";

const steps = names.map((id, index): Step => ({
  kind: "agent",
  id,
  name: `Part ${index + 1} of the shop`,
  agent: index % 2 === 0 ? "codex" : "claude",
  files: "changes",
  brief: paragraph.repeat(20),
  gives: "the change",
  after: index === 0 ? [] : [`step-${index}`],
}));
const long: Workflow = { ...workflow, name: "Build the shop", steps, loops: [] };

/** Gemini's program cuts an answer of a tool at about 10,000 bytes, and says nothing in the answer. */
const MOST = 9500;
/** How long an answer is on its way to the agent. */
const bytesOf = (text: string) => new TextEncoder().encode(JSON.stringify(text)).length;

const at = "2026-12-24T10:00:00.000Z";

/** 300 things that an agent said or did, about 100,000 characters. */
const chatOf = (id: string): readonly ChatEntry[] =>
  Array.from({ length: 300 }, (_, index) => ({
    at,
    who: index % 3 === 0 ? "agent" : "action",
    text: `${id} ${index}: ${paragraph.repeat(4)}`,
  }));

/** A run of that drawing. Nobody can press Run on it: no check follows its steps. So it is saved by hand. */
const makeLongRun = Effect.fnUntraced(function* (place: TestPlace) {
  const { workId } = yield* place.whileOpen((server) => createWork(server));
  const { plan, runId } = runRecord();
  const run = runRecord({ workId, folder: place.project, plan: { ...plan, workflow: long } });
  yield* Effect.flatMap(Store, ({ addRun }) => addRun(run)).pipe(
    Effect.provide(layerStore.pipe(Layer.provide(layerDatabase(place.database))), { local: true }),
  );
  return { workId, runId };
});

it.live("a run of 20 steps with long chats is told in short, and the rest only when asked", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const { talk } = place.agents;
    const { workId, runId } = yield* makeLongRun(place);
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        yield* watchUntil(server, workId, nowHas("The next step starts"));
        for (const id of names) {
          talk.entries.set(`chat-${id}`, chatOf(id));
          const said = paragraph.repeat(60);
          const changedFiles = [`src/${id}.ts`, `src/${id}.test.ts`];
          yield* pushAll(place, runId, [started(id), ended(id, { said, changedFiles })]);
        }
        yield* pushAll(place, runId, [{ type: "finished" }]);
        yield* watchUntil(server, workId, ({ state }) => state === "done");
        const { chatId } = yield* server.askWorkflow({ workId, words: "How is it?", by: null });
        const read = yield* WorkflowReading;
        const stepId = "step-7";
        const allChats = names.flatMap(chatOf).reduce((sum, { text }) => sum + text.length, 0);
        expect(allChats).toBeGreaterThan(2_000_000);
        expect(talk.begun[0]?.text.length).toBeLessThan(3500);
        const texts = [
          [yield* read.state(chatId, {}), 3000],
          [yield* read.step(chatId, { stepId }), 9000],
          [yield* read.stepChat(chatId, { stepId }), MOST],
          [yield* read.drawing(chatId, { path: "first" }), MOST],
          [yield* read.files(chatId, {}), 2000],
        ] as const;
        for (const [text, most] of texts) expect(bytesOf(text)).toBeLessThan(most);

        // Signs that take three bytes each, and lines that are nothing but signs with a \ before them.
        for (const long of ["चाबी मेज़ पर है। ".repeat(4000), '"\\"\t'.repeat(9000)]) {
          talk.entries.set(`chat-${stepId}`, [{ at, who: "agent", text: long }]);
          for (const part of [undefined, 1, 2]) {
            expect(bytesOf(yield* read.stepChat(chatId, { stepId, part }))).toBeLessThan(MOST);
          }
        }
      }),
    );
  }).pipe(Effect.scoped),
);
