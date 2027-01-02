// In a drawing of a normal chat the goal follows the chat, and each run keeps the one it was given.
import type { CallError, WorkView } from "@combraton/drawing/views";
import type { RunnerError } from "@combraton/runner";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import type { Handlers } from "../src/index.ts";
import { ended, workflow } from "./examples.ts";
import { again } from "./more-runs.ts";
import { finished } from "./path-notes.ts";
import { lastStart } from "./second-path.ts";
import {
  makeTestPlace,
  projectId,
  pushAll,
  runStateIs,
  setup,
  type TestPlace,
  watchUntil,
} from "./testkit.ts";

const chatId = "a normal chat";
const red = { at: "2026-12-25T10:01:00.000Z", text: "Paint it red" };
const blue = { at: "2026-12-25T10:02:00.000Z", text: "No, paint it BLUE instead" };
const both = `${red.text}\n\n${blue.text}`;

interface Grown {
  readonly workId: string;
  readonly place: TestPlace;
  readonly server: Handlers;
  /** The work as a page gets it that is opened now. */
  readonly open: Effect.Effect<WorkView, CallError>;
  /** Presses Run and gives the goal that the runner was told. */
  readonly run: Effect.Effect<string, CallError>;
  readonly writes: (said: readonly (typeof red)[] | null) => Effect.Effect<void>;
}

/** A chat in which the person wrote "Paint it red", with a drawing that was made from it. */
const grown = <A>(test: (at: Grown) => Effect.Effect<A, CallError | RunnerError>, goal = "") =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const writes: Grown["writes"] = (said) =>
      Effect.sync(() => void place.agents.personSaid.set(chatId, said));
    place.chats.set(chatId, {
      agent: "claude",
      said: "Done.",
      isInProject: true,
      point: { chatId },
    });
    yield* writes([red]);
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        yield* server.saveProjectSetup({ projectId, setup });
        const from = { kind: "workflow", workflow } as const;
        const { workId } = yield* server.createWork({ projectId, goal, from, chatId });
        const open = Effect.suspend(() => watchUntil(server, workId, () => true));
        const run = Effect.gen(function* () {
          const isFirst = (yield* open).runs.length === 0;
          const first = Effect.map(server.startRun({ workId, seen: 1 }), ({ runId }) => runId);
          return (yield* lastStart(place, yield* isFirst ? first : again(server, workId))).goal;
        });
        yield* test({ workId, place, server, open, run, writes });
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer));

describe("the goal of a drawing of a chat", () => {
  it.live("has what the person wrote there later, once the drawing is opened again", () =>
    grown(({ open, writes }) =>
      Effect.gen(function* () {
        expect((yield* open).goal).toBe(red.text);
        yield* writes([red, blue]);
        expect((yield* open).goal).toBe(both);
      }),
    ),
  );

  it.live("is read once more by Run, and then stays while that run goes on", () =>
    grown(({ open, run, writes }) =>
      Effect.gen(function* () {
        expect((yield* open).goal).toBe(red.text);
        yield* writes([red, blue]);
        expect(yield* run).toBe(both);
        yield* writes([red, blue, { ...blue, text: "Now green" }]);
        expect((yield* open).goal).toBe(both);
      }),
    ),
  );

  it.live("is read anew by each run, and each run keeps its own", () =>
    grown(({ workId, place, server, open, run, writes }) =>
      Effect.gen(function* () {
        expect(yield* run).toBe(red.text);
        const first = (yield* open).runs[0]!;
        yield* place.runner.push(first.runId, { type: "ended" });
        yield* watchUntil(server, workId, runStateIs("ended"));
        yield* writes([red, blue]);
        // Nothing runs, so the page shows what the next run gets, and what the run on it had.
        expect(yield* open).toMatchObject({ goal: both, runs: [{ goal: red.text }] });
        expect(yield* run).toBe(both);
        const now = yield* open;
        expect(now.runs[0]?.goal).toBeUndefined();
        expect((yield* server.receipt({ runId: first.runId })).asked).toBe(red.text);
        expect((yield* server.receipt({ runId: now.runs[0]!.runId })).asked).toBe(both);
      }),
    ),
  );

  it.live("is the one that the question before another run showed, or nothing starts", () =>
    grown(({ workId, place, server, open, run, writes }) =>
      Effect.gen(function* () {
        yield* run;
        yield* place.runner.push((yield* open).runs[0]!.runId, { type: "ended" });
        yield* watchUntil(server, workId, runStateIs("ended"));
        const asked = Effect.map(server.toRunAgain({ workId }), ({ version, number, goal }) => ({
          workId,
          seen: version,
          number,
          goal,
        }));
        const old = yield* asked;
        yield* writes([red, blue]);
        const refused = server.runAgain(old).pipe(Effect.catch((error) => Effect.succeed(error)));
        expect(yield* refused).toMatchObject({
          message: "The goal has changed since you looked at it.",
          nextAction: "Look at it again, then press “Run it again”.",
        });
        expect((yield* server.listRuns({ workId })).runs).toHaveLength(1);
        const { runId } = yield* server.runAgain(yield* asked);
        expect((yield* lastStart(place, runId)).goal).toBe(both);
        // A second click gives the run of the first one, whatever was written since.
        yield* writes([red]);
        expect(yield* server.runAgain({ ...old, goal: both })).toEqual({ runId });
      }),
    ),
  );

  it.live("stays the same for a second path of a run", () =>
    grown(({ workId, place, server, open, run, writes }) =>
      Effect.gen(function* () {
        yield* run;
        const { runId } = (yield* open).runs[0]!;
        const approved = ended("review", { verdict: "approved" });
        yield* pushAll(place, runId, [approved, finished]);
        yield* watchUntil(server, workId, runStateIs("done"));
        yield* writes([red, blue]);
        const how = { stepId: "review", kind: "branch", note: "", by: null } as const;
        const second = yield* server.branchFrom({ runId, ...how });
        expect((yield* server.receipt(second)).asked).toBe(red.text);
        expect((yield* open).goal).toBe(red.text);
      }),
    ),
  );

  it.live("fits the answer that is handed on, when a message comes while Run is pressed", () =>
    grown(({ place, run }) =>
      Effect.gen(function* () {
        const { chatsAtWork, personSaid } = place.agents;
        // The person writes just after Run saw that the chat is not at work.
        const look = chatsAtWork.has.bind(chatsAtWork);
        chatsAtWork.has = (id) => {
          const isAtWork = look(id);
          personSaid.set(chatId, [red, blue]);
          chatsAtWork.add(chatId);
          return isAtWork;
        };
        // "Done." is the answer to the first message.
        expect(yield* run).toBe(red.text);
      }),
    ),
  );

  it.live("can be asked for, for the page of the chat itself", () =>
    grown(({ server, writes }) =>
      Effect.gen(function* () {
        yield* writes([red, { ...blue, text: "PASSWORD=Zq7Vn2Kd" }]);
        expect(yield* server.chatGoal({ chatId })).toEqual({
          goal: `${red.text}\n\nPASSWORD=[hidden]`,
        });
        yield* writes(null);
        expect(yield* server.chatGoal({ chatId })).toEqual({ goal: null });
      }),
    ),
  );

  it.live("leaves the chat free for another drawing once its run is merged", () =>
    grown(({ workId, place, server, open, run }) =>
      Effect.gen(function* () {
        yield* open;
        yield* run;
        const [begun] = (yield* open).runs;
        const { runId } = begun!;
        const approved = ended("review", { verdict: "approved" });
        yield* pushAll(place, runId, [approved, finished]);
        yield* watchUntil(server, workId, runStateIs("done"));
        const { state: seen } = yield* server.toMerge({ runId });
        yield* server.merge({ runId, seen });
        expect((yield* open).runs[0]?.mergedAt).not.toBeNull();
        // From this the page tells that it is over, and that it began with this chat.
        expect(yield* Stream.runHead(server.watchAllWork({}))).toMatchObject({
          value: { rows: [{ state: "done", startedFromChat: chatId, archived: false }] },
        });
      }),
    ),
  );

  it.live("is what was read last when the chat cannot be read at Run", () =>
    grown(({ open, run, writes }) =>
      Effect.gen(function* () {
        yield* open;
        yield* writes(null);
        expect((yield* open).goal).toBe(red.text);
        expect(yield* run).toBe(red.text);
      }),
    ),
  );

  it.live("stops Run with a reason when the chat could never be read", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      place.agents.personSaid.set(chatId, null);
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* server.saveProjectSetup({ projectId, setup });
          const from = { kind: "workflow", workflow } as const;
          const { workId } = yield* server.createWork({ projectId, goal: "", from, chatId });
          const problem = yield* Effect.flip(server.startRun({ workId, seen: 1 }));
          expect(problem.message).toContain("What you asked in the chat could not be read");
          expect((yield* watchUntil(server, workId, () => true)).runs).toEqual([]);
        }),
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

  it.live("is only what the person typed, when they typed one", () =>
    grown(
      ({ open, run, writes }) =>
        Effect.gen(function* () {
          yield* writes([red, blue]);
          expect((yield* open).goal).toBe("Paint the door");
          expect(yield* run).toBe("Paint the door");
        }),
      "Paint the door",
    ),
  );
});
