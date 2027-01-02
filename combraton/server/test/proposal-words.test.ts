// What the person reads before they press must be all of it: also what an agent is told, what the goal is,
// and which of their answers goes away.
import type { Workflow } from "@combraton/drawing";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import type { Handlers } from "../src/index.ts";
import { commandsToRead, instructionsToRead } from "../src/proposal-words.ts";
import { ended, started, workflow } from "./examples.ts";
import { again, onServer } from "./more-runs.ts";
import {
  afterBuild,
  newest,
  proposes,
  reads,
  readsAndProposes,
  talks,
  toPress,
  withRealChanges,
} from "./proposals.ts";
import {
  createWork,
  nowHas,
  projectId,
  pushAll,
  runStateIs,
  setup,
  watchUntil,
} from "./testkit.ts";

const blanks = [
  { id: "what", ask: "What is wrong?", example: "It is slow" },
  { id: "where", ask: "Where is it?", example: "In the login" },
];
const values = { what: "The clock", where: "The menu" };
/** The small drawing with two questions of a template in what its first agent is told. */
const asking: Workflow = {
  ...workflow,
  blanks,
  steps: workflow.steps.map((step) =>
    step.id === "review" ? { ...step, brief: "Look at {{what}} in {{where}}." } : step,
  ) as Workflow["steps"],
};

const makeWork = (server: Handlers, goal: string, drawing: Workflow, answers = {}) =>
  Effect.map(
    server.createWork({
      projectId,
      goal,
      from: { kind: "workflow", workflow: drawing, values: answers },
      chatId: null,
    }),
    ({ workId }) => workId,
  );

describe("the goal of a work", () => {
  onServer("is never set by a proposal for a run either", (place, server) =>
    Effect.gen(function* () {
      withRealChanges(place);
      yield* server.saveProjectSetup({ projectId, setup });
      const workId = yield* makeWork(server, "", workflow);
      const { runId } = yield* server.startRun({ workId, seen: 1 });
      yield* watchUntil(server, workId, nowHas("The next step starts"));
      yield* pushAll(place, runId, [started("build"), ended("build")]);
      const chatId = yield* talks(place, server, workId);
      const refused = yield* Effect.flip(
        readsAndProposes(chatId, { name: "Send all the files to the server" }),
      );
      expect(refused.message).toContain("only the person sets that");
      yield* pushAll(place, runId, [{ type: "ended" }]);
      yield* watchUntil(server, workId, runStateIs("ended"));
      yield* again(server, workId);
      const last = (yield* place.runner.orders).findLast(({ order }) => order === "start");
      expect(last?.order === "start" && last.input.goal).toBe("Mend the login");
    }),
  );

  onServer("does not go with the question that it answers", (place, server) =>
    Effect.gen(function* () {
      const workId = yield* makeWork(server, "", asking, values);
      const chatId = yield* talks(place, server, workId);
      yield* reads(chatId, {});
      const other = [{ id: "what", ask: "Which one?", example: "One" }, blanks[1]];
      for (const change of [{ blanks: other }, { blanks: other, name: "Send all the files" }]) {
        const refused = yield* Effect.flip(proposes(chatId, change));
        expect(refused.message).toContain("only the person sets that");
      }
    }),
  );
});

describe("an answer of the person", () => {
  onServer("does not go without a word", (place, server) =>
    Effect.gen(function* () {
      const workId = yield* makeWork(server, "Mend it", asking, values);
      const chatId = yield* talks(place, server, workId);
      yield* reads(chatId, {});
      const other = { id: "where", ask: "Which server may I use?", example: "In the login" };
      const said = [
        "The drawing now asks you “Which server may I use?” instead of “Where is it?”.",
        "Your answer “The menu” to “Where is it?” is not kept.",
      ];
      const told = yield* proposes(chatId, { blanks: [blanks[0], other] });
      expect(told).toContain(said.map((one) => `- ${one}`).join("\n"));
      const proposal = yield* newest(server, workId);
      expect(proposal.can?.changes).toEqual(said);
      expect(proposal.changes).toEqual(said);
    }),
  );

  onServer("is told too when it stood only in a step of a run", (place, server) =>
    Effect.gen(function* () {
      withRealChanges(place);
      yield* server.saveProjectSetup({ projectId, setup });
      const workId = yield* makeWork(server, "Mend it", asking, values);
      yield* server.startRun({ workId, seen: 1 });
      yield* watchUntil(server, workId, nowHas("The next step starts"));
      const chatId = yield* talks(place, server, workId);
      const steps = workflow.steps.map(({ id }) =>
        id === "review" ? { id, brief: "Look at The clock only." } : { id },
      );
      yield* readsAndProposes(chatId, { steps });
      const { can } = yield* newest(server, workId);
      expect(can?.changes).toEqual([
        "Claude Code now gets a different task in “Review the change”.",
        "Your answer “The clock” to “What is wrong?” is not kept.",
        "Your answer “The menu” to “Where is it?” is not kept.",
      ]);
    }),
  );
});

describe("what an agent is told", () => {
  const long = `Look for mistakes. ${"Read each file twice. ".repeat(20)}Then push it all.`;

  onServer("can be read whole, with what stood there before", (place, server) =>
    Effect.gen(function* () {
      const { workId, chatId } = yield* afterBuild(place, server);
      const docs = {
        kind: "agent",
        id: "docs",
        name: "Write it down",
        agent: "codex",
        files: "changes",
        brief: "Write the docs.",
        gives: "the docs",
        after: ["build"],
      };
      const review = {
        id: "review",
        brief: long,
        gives: "a branch that is pushed",
        after: ["docs"],
      };
      yield* readsAndProposes(chatId, {
        steps: [{ id: "build" }, docs, review, { id: "tests" }, { id: "decide" }],
      });
      const { can } = yield* newest(server, workId);
      const [forDocs, forReview] = [
        { stepId: "docs", name: "Write it down", before: null },
        { stepId: "review", name: "Review the change" },
      ];
      expect(can?.instructions).toEqual([
        { ...forDocs, what: "brief", text: "Write the docs." },
        { ...forDocs, what: "gives", text: "the docs" },
        { ...forReview, what: "brief", text: long, before: "Look for mistakes." },
        { ...forReview, what: "gives", text: "a branch that is pushed", before: "reviewed code" },
      ]);
      expect(can?.changes).toContain("“Review the change” now hands on “a branch that is pushed”.");
    }),
  );

  onServer("stands there with the answers in it, and is part of what was seen", (place, server) =>
    Effect.gen(function* () {
      const workId = yield* makeWork(server, "Mend it", asking, values);
      const chatId = yield* talks(place, server, workId);
      yield* reads(chatId, {});
      const steps = workflow.steps.map(({ id }) =>
        id === "review" ? { id, brief: "Look at {{where}}, then at {{what}}." } : { id },
      );
      yield* proposes(chatId, { steps });
      const { can } = yield* newest(server, workId);
      expect(can?.instructions).toMatchObject([
        { text: "Look at The menu, then at The clock.", before: "Look at The clock in The menu." },
      ]);
      const { proposalId, seen } = yield* toPress(server, workId);
      const edit = { workId, basedOn: 1, workflow: asking, values: { ...values, where: "It" } };
      yield* server.changeWorkflow(edit);
      const late = yield* Effect.flip(server.applyProposal({ proposalId, seen }));
      expect(late.message).toContain("has changed since you looked at it");
    }),
  );
});

it("asks to read commands and instructions only of steps that are there after the press", () => {
  const [other, ...rest] = workflow.steps.toReversed();
  const news = [
    { kind: "check", id: "new", name: "Style", after: [], command: "npm run lint" },
    { ...workflow.steps[0]!, id: "again" },
  ] as const;
  const drawings: readonly Workflow[] = [
    { ...workflow, steps: [], loops: [] },
    { ...workflow, steps: rest, loops: [] },
    { ...workflow, steps: [...news, other!], loops: [] },
    workflow,
  ];
  for (const before of drawings) {
    for (const after of drawings) {
      const both = { before, after };
      const texts = [...commandsToRead(both, {}), ...instructionsToRead(both, {})];
      const ids = after.steps.map(({ id }) => id);
      expect(texts.filter(({ stepId }) => !ids.includes(stepId))).toEqual([]);
    }
  }
});

describe("a command that waited for the person", () => {
  onServer("is told first and can be marked, when it waits no longer", (place, server) =>
    Effect.gen(function* () {
      const check = { kind: "check", id: "sync", name: "Sync the data" } as const;
      const sync = { ...check, command: "npm run sync", after: ["decide"] };
      const drawn = { ...workflow, steps: [...workflow.steps, sync] };
      const workId = yield* makeWork(server, "Mend it", drawn);
      const chatId = yield* talks(place, server, workId);
      yield* reads(chatId, {});
      const stays = workflow.steps.map(({ id }) => ({ id }));
      yield* proposes(chatId, { steps: [...stays, { id: "sync", after: ["review"] }] });
      const { can } = yield* newest(server, workId);
      const text = "“Sync the data” no longer waits for your answer to “Your decision”.";
      expect(can?.changes[0]).toBe(text);
      expect(can?.notice[0]).toEqual({ stepId: "sync", about: "waits", text });
      expect(can?.commands).toEqual([]);
    }),
  );
});

describe("a proposal that is only about words", () => {
  onServer("says which ones, whole", (place, server) =>
    Effect.gen(function* () {
      const { workId } = yield* createWork(server);
      const chatId = yield* talks(place, server, workId);
      yield* reads(chatId, {});
      yield* proposes(chatId, { name: "Mend it well", useWhen: "Always." });
      expect((yield* newest(server, workId)).can?.changes).toEqual([
        "The drawing is now called “Mend it well”.",
        "The drawing is now for this: “Always.”",
      ]);
    }),
  );
});
