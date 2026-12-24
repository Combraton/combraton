// The notes of agents when a work has two paths, when a path is merged, and when it began in a chat.
import type { NoteView } from "@combraton/drawing/views";
import { type AgentNote, type RunEvent, StepMemory } from "@combraton/runner";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import type { Handlers } from "../src/index.ts";
import { ended, paused, started, workflow } from "./examples.ts";
import {
  goal,
  makeTestPlace,
  projectId,
  pushAll,
  runStateIs,
  setup,
  startWork,
  type TestPlace,
  watchUntil,
} from "./testkit.ts";

const wrote = (stepId: string, ...texts: readonly string[]): readonly RunEvent[] => {
  const about = { kind: "decision", by: "agent", files: [] } as const;
  const notes = texts.map((text): AgentNote => ({ ...about, text }));
  const verdict = stepId === "review" ? "approved" : null;
  return [started(stepId), ended(stepId, { notes, verdict })];
};
const finished: RunEvent = { type: "finished" };
const textsOf = (notes: readonly Pick<NoteView, "text">[]) =>
  notes.map(({ text }) => text).toSorted();
const memoryOf = (server: Handlers) =>
  Effect.map(server.listMemory({ projectId }), ({ memories }) => memories);
const decide = Effect.fnUntraced(function* (server: Handlers, text: string, keep: boolean) {
  const memoryIds = (yield* memoryOf(server))
    .filter((note) => note.text === text)
    .map(({ memoryId }) => memoryId);
  yield* server.decideMemory({ memoryIds, keep });
});
const folderOf = ({ runner }: TestPlace, runId: string) =>
  Effect.map(runner.orders, (orders) => {
    const start = orders.find((one) => one.order === "start" && one.input.runId === runId);
    if (start?.order !== "start") throw new Error("This run never began.");
    return start.input.folder;
  });

it.live.each([
  ["is over", "done", finished],
  ["is paused", "paused", paused("youStopped", "build")],
] as const)(
  "what the person said about notes stays when a run that %s is looked at and merged",
  ([, state, last]) =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const fs = yield* FileSystem.FileSystem;
      const decided = {
        decisions: [
          { text: "Use UTC", confirmed: true },
          { text: "Ask first", confirmed: false },
        ],
        notesDropped: 1,
      };
      const runId = yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const work = yield* startWork(server);
          const run = { runId: work.runId };
          const events = [...wrote("build", "Use UTC", "Use tabs", "Ask first"), last];
          yield* pushAll(place, run.runId, events);
          yield* watchUntil(server, work.workId, runStateIs(state));
          yield* server.receipt(run);
          yield* decide(server, "Use UTC", true);
          yield* decide(server, "Use tabs", false);

          yield* fs.writeFileString(`${yield* folderOf(place, run.runId)}/login.ts`, "new");
          const { state: seen } = yield* server.toMerge(run);
          expect(yield* server.receipt(run)).toMatchObject({ ...decided, files: ["login.ts"] });
          expect(yield* server.merge({ ...run, seen })).toMatchObject({ result: "merged" });
          expect(yield* server.receipt(run)).toMatchObject(decided);
          return run.runId;
        }),
      );
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const receipt = yield* server.receipt({ runId });
          expect(receipt).toMatchObject({ ...decided, mergedAt: expect.any(String) });
          expect(textsOf(yield* memoryOf(server))).toEqual(["Ask first", "Use UTC"]);
        }),
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

/** What a step of this run is given now. Each call is a new round, because a round stays as it was. */
const makeGiven = (place: TestPlace) => {
  let round = 10;
  return Effect.fnUntraced(function* (runId: string, stepId: string) {
    round += 1;
    const step = { runId, stepId, round, projectId, goal, brief: "Build it.", agent: "codex" };
    const folder = yield* folderOf(place, runId);
    return yield* (yield* StepMemory).textFor({ ...step, folder, agent: "codex" });
  });
};

it.live("each path has its own notes, and is given those of the other one when they count", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const given = makeGiven(place);
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { runId, workId } = yield* startWork(server);
        const first = [...wrote("build", "Built so"), ...wrote("review", "Seen so", "Both")];
        yield* pushAll(place, runId, [...first, finished]);
        yield* watchUntil(server, workId, runStateIs("done"));
        yield* server.receipt({ runId });

        const how = { stepId: "build", kind: "branch", note: "", by: null } as const;
        const second = yield* server.branchFrom({ runId, ...how });
        yield* watchUntil(
          server,
          workId,
          ({ runs }) => runs[1]?.now.includes("next step") ?? false,
        );
        const early = yield* given(second.runId, "review");
        expect(early.others).toContain('"Built so"');
        expect(early.others).not.toContain('"Seen so"');
        yield* decide(server, "Seen so", true);
        expect((yield* given(second.runId, "review")).confirmed).toContain('"Seen so"');

        yield* pushAll(place, second.runId, [...wrote("review", "Both", "Seen anew"), finished]);
        yield* watchUntil(server, workId, ({ runs }) => runs[1]?.state === "done");
        const other = yield* given(runId, "review");
        expect(other.others).toContain('"Both"');
        expect(other.others).not.toContain('"Seen anew"');

        // What both wrote down is on both receipts, and one note in the memory.
        const notesOn = (run: { readonly runId: string }) =>
          Effect.map(server.receipt(run), ({ decisions }) => textsOf(decisions));
        expect(yield* notesOn({ runId })).toEqual(["Both", "Built so", "Seen so"]);
        expect(yield* notesOn(second)).toEqual(["Both", "Seen anew"]);
        expect(textsOf(yield* memoryOf(server))).toEqual([
          "Both",
          "Built so",
          "Seen anew",
          "Seen so",
        ]);
        const taken = yield* server.stepDetails({ ...second, stepId: "build", round: null });
        expect(textsOf(taken.notes)).toEqual(["Built so"]);
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live("a step that is done again is not told what its first try wrote down", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const given = makeGiven(place);
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { runId, workId } = yield* startWork(server);
        yield* pushAll(place, runId, [...wrote("build", "Built so"), finished]);
        yield* watchUntil(server, workId, runStateIs("done"));
        const how = { stepId: "build", kind: "redo", note: "", by: null } as const;
        const second = yield* server.branchFrom({ runId, ...how });
        yield* watchUntil(
          server,
          workId,
          ({ runs }) => runs[1]?.now.includes("next step") ?? false,
        );
        expect(yield* given(second.runId, "build")).toEqual({ confirmed: "", others: "" });
        // Another piece of work is no other path: there the note comes along as a hint.
        const next = yield* startWork(server);
        expect((yield* given(next.runId, "build")).others).toContain('"Built so"');
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live("the card of the chat that work began in is given nothing and writes nothing", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const chatId = "a normal chat";
    const chat = { agent: "gemini", said: "We sort by date.", isInProject: true } as const;
    place.chats.set(chatId, { ...chat, point: { chatId } });
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        yield* server.saveProjectSetup({ projectId, setup });
        yield* server.saveMemory({ projectId, kind: "decision", text: "Mine", files: [], chatId });
        const from = { kind: "template", templateId: "build-then-review", values: {} } as const;
        const { workId } = yield* server.createWork({ projectId, goal, from, chatId });
        const { version, workflow: drawn } = yield* watchUntil(server, workId, () => true);
        const values = { what_to_build: "A list", proof_command: "npm test" };
        yield* server.changeWorkflow({
          workId,
          basedOn: version,
          workflow: drawn ?? workflow,
          values,
        });
        const { version: seen } = yield* watchUntil(server, workId, () => true);
        const { runId } = yield* server.startRun({ workId, seen });
        yield* watchUntil(server, workId, ({ runs }) => runs[0]?.steps[0]?.state === "done");
        yield* pushAll(place, runId, [finished]);
        yield* watchUntil(server, workId, runStateIs("done"));
        const card = yield* server.stepDetails({ runId, stepId: "your_chat", round: null });
        expect(card).toMatchObject({ notes: [], memoryGiven: [], memoryText: "" });
        expect((yield* server.receipt({ runId })).decisions).toEqual([]);
        expect(yield* memoryOf(server)).toMatchObject([{ text: "Mine", uses: [] }]);
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
