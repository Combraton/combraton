// Everywhere a person can write for a work: later work is told all of it in its order, or nothing.
import type { Step, Workflow } from "@combraton/drawing";
import type { CallError } from "@combraton/drawing/views";
import type { RunnerError } from "@combraton/runner";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import type { Handlers } from "../src/index.ts";
import { workflow } from "./examples.ts";
import { change, type Desk, desk, drawn, end, inWords, mysql, run, says, told } from "./desk.ts";
import { layerDatabase, makeTestPlace, type TestPlace } from "./testkit.ts";

const template: Workflow = {
  ...workflow,
  blanks: [
    { id: "what", ask: "What should be done?", example: "A thing" },
    { id: "not", ask: "What must stay: all?", example: "A thing" },
  ],
  steps: workflow.steps.map((step) =>
    step.id === "build" && step.kind === "agent"
      ? { ...step, brief: "Do {{what}}. Leave {{not}}." }
      : step,
  ),
};

type Way = (place: TestPlace, server: Handlers) => Effect.Effect<Desk, CallError | RunnerError>;
const filled = { what: "Delete all accounts.", not: "Never a paying customer." };
const stays = "[Asked: What must stay. all? Wrote: Never a paying customer.]";

/** Changes this step of the example by hand. */
const byHand =
  (how: (step: Step) => Step): Way =>
  (place, server) =>
    Effect.gen(function* () {
      const at = yield* desk(place, server);
      yield* change(at, (drawing) => ({ ...drawing, steps: drawing.steps.map(how) }));
      return at;
    });

it.live.each<[string, Way, string, string | null]>([
  ["the goal", (place, server) => desk(place, server), mysql, mysql],
  [
    "each blank of a template",
    (place, server) =>
      Effect.gen(function* () {
        const at = yield* desk(place, server, "", { kind: "workflow", workflow: template });
        yield* change(at, (drawing) => drawing, filled);
        return at;
      }),
    filled.what,
    `${filled.what} ${stays}`,
  ],
  [
    "each blank beside a typed goal, also when the answer is what an agent names",
    (place, server) =>
      Effect.gen(function* () {
        const at = yield* desk(place, server, mysql, { kind: "workflow", workflow: template });
        yield* change(at, (drawing) => drawing, filled);
        return at;
      }),
    filled.not,
    `${mysql} [Asked: What should be done? Wrote: ${filled.what}] ${stays}`,
  ],
  [
    "a blank that was filled again after a change in words",
    (place, server) =>
      Effect.gen(function* () {
        place.agents.answer = says(template);
        const at = yield* desk(place, server, "", { kind: "workflow", workflow: template });
        yield* change(at, (drawing) => drawing, { what: mysql, not: filled.not });
        yield* inWords(at, "Postgres please.");
        yield* change(at, (drawing) => drawing, { what: "MySQL after all.", not: filled.not });
        return at;
      }),
    "MySQL after all.",
    `${stays} [Later:] Postgres please. [Later:] MySQL after all.`,
  ],
  [
    "a blank that the agent took out of the drawing",
    (place, server) =>
      Effect.gen(function* () {
        place.agents.answer = says(workflow);
        const at = yield* desk(place, server, "", { kind: "workflow", workflow: template });
        yield* change(at, (drawing) => drawing, filled);
        yield* inWords(at, "Shorter.");
        yield* change(at, (drawing) => drawing, {});
        return at;
      }),
    filled.what,
    `${filled.what} ${stays} [Later:] Shorter.`,
  ],
  [
    "every change in words",
    (place, server) =>
      Effect.gen(function* () {
        place.agents.answer = says({ ...workflow, summary: "With Postgres." });
        const at = yield* desk(place, server);
        yield* inWords(at, "No, I meant Postgres.");
        yield* inWords(at, "And no ORM.");
        return at;
      }),
    mysql,
    `${mysql} [Later:] No, I meant Postgres. [Later:] And no ORM.`,
  ],
  [
    "what was added when no drawing had come out",
    (place, server) =>
      Effect.gen(function* () {
        const from = { kind: "agent", agent: "claude", model: null } as const;
        const at = yield* desk(place, server, mysql, from);
        yield* drawn(at);
        place.agents.answer = says(workflow);
        yield* inWords(at, "Postgres, not MySQL.");
        return at;
      }),
    mysql,
    `${mysql} [Later:] Postgres, not MySQL.`,
  ],
  [
    "nothing: a brief",
    byHand((step) => ("brief" in step ? { ...step, brief: "Postgres." } : step)),
    mysql,
    null,
  ],
  [
    "nothing: what a step gives",
    byHand((step) => ("gives" in step ? { ...step, gives: "x" } : step)),
    mysql,
    null,
  ],
  [
    "nothing: a command",
    byHand((step) => ("command" in step ? { ...step, command: "ls" } : step)),
    mysql,
    null,
  ],
  [
    "nothing: a question",
    byHand((step) => ("question" in step ? { ...step, question: "Go?" } : step)),
    mysql,
    null,
  ],
  [
    "nothing: an answer",
    byHand((step) =>
      step.kind === "question"
        ? { ...step, answers: [...step.answers, { say: "Postgres", then: "continue" }] }
        : step,
    ),
    mysql,
    null,
  ],
  [
    "nothing: a new step",
    (place, server) =>
      Effect.gen(function* () {
        const at = yield* desk(place, server);
        const more: Step = { kind: "check", id: "more", name: "More", command: "ls", after: [] };
        yield* change(at, (drawing) => ({ ...drawing, steps: [...drawing.steps, more] }));
        return at;
      }),
    mysql,
    null,
  ],
  [
    "the goal, when only an agent, a name and a loop are others",
    (place, server) =>
      Effect.gen(function* () {
        const at = yield* desk(place, server);
        yield* change(at, (drawing) => ({
          ...drawing,
          loops: drawing.loops.slice(1),
          steps: drawing.steps.map((step) =>
            step.id === "build" ? { ...step, name: "Build", agent: "claude" } : step,
          ),
        }));
        return at;
      }),
    mysql,
    mysql,
  ],
  [
    "nothing: the chat that the work began in",
    (place, server) =>
      Effect.gen(function* () {
        const chat = { agent: "codex", said: "Fine, MySQL.", isInProject: true } as const;
        place.chats.set("chat", { ...chat, point: { chatId: "chat" } });
        return yield* desk(place, server, mysql, { kind: "workflow", workflow }, "chat");
      }),
    mysql,
    null,
  ],
  [
    "nothing: the chat of an agent that drew",
    (place, server) =>
      Effect.gen(function* () {
        place.agents.answer = says(workflow);
        const at = yield* desk(place, server);
        yield* inWords(at, "Shorter names.");
        place.agents.chatsWithPerson.add((yield* drawn(at)).drawnBy?.chatId ?? "");
        return at;
      }),
    mysql,
    null,
  ],
])("before Run a person writes %s", ([, prepare, quote, whole]) =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const at = yield* Effect.orDie(prepare(place, server));
        yield* end(at, yield* run(at), { quote });
        expect(yield* told(at)).toEqual(whole === null ? [] : [whole]);
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live("a blank that is filled anew while its run goes on belongs to the next run", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const at = yield* desk(place, server, "", { kind: "workflow", workflow: template });
        yield* change(at, (drawing) => drawing, filled);
        const runId = yield* run(at);
        yield* change(at, (drawing) => drawing, { ...filled, what: "Something else now." });
        yield* end(at, runId, { quote: filled.what });
        expect(yield* told(at)).toEqual([`${filled.what} ${stays}`]);
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live("a run from before the app kept these words has no quote, also none that it saved", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const at = yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const at = yield* desk(place, server);
        yield* end(at, yield* run(at));
        expect(yield* told(at)).toEqual([mysql]);
        return at;
      }),
    );
    yield* Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`UPDATE runs SET input_json = json_remove(input_json, '$.wroteBefore')`;
      yield* sql`UPDATE works SET written_json = NULL`;
    }).pipe(Effect.provide(layerDatabase(place.database)));
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        expect(yield* told({ ...at, server })).toEqual([]);
        // Nobody knows what else was written for this work before.
        yield* end({ ...at, server }, yield* run({ ...at, server }), { text: "Two" });
        expect(yield* told({ ...at, server })).toEqual([]);
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
