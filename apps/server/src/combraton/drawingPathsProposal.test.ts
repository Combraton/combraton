// A proposal of the agent in the chat about a workflow, with the real runner, real commands and a real
// repository: no command of it runs before the person pressed "Apply", and then each one runs once.
import { ReadyAgents, WorkflowChats } from "@combraton/server";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
// oxlint-disable-next-line effecttsgo/node-builtin-import -- the test looks into the folder of a run
import * as NodeFS from "node:fs";

import {
  agentStep,
  checkStep,
  foldersOf,
  isOver,
  makePlace,
  onThisComputer,
  type OpenApp,
  questionStep,
  sayYes,
  startWork,
  writes,
} from "./drawingPathsTestkit.ts";
import { workflowChatId } from "./workflowChatIds.ts";

const slow = 60_000;
const agents = { "The build": writes("built.txt", () => "all") };
const drawn = [
  agentStep("build"),
  checkStep("check", "built.txt", ["build"]),
  questionStep("question", ["check"]),
];

/** Claude is ready and answers. The person asked for one more command. */
const layerSomebodyAsks = Layer.merge(
  Layer.succeed(ReadyAgents, {
    list: Effect.succeed(["claude"] as const),
    offers: () => Effect.succeed(true),
    worksWith: () => Effect.succeed(null),
    isOfAnother: () => Effect.succeed(false),
    modelsOf: () => Effect.succeed({ models: [], isWhole: false }),
  }),
  Layer.succeed(WorkflowChats, {
    idOf: workflowChatId,
    begin: () => Effect.void,
    write: () => Effect.void,
    has: () => Effect.succeed(false),
    entriesOf: () =>
      Effect.succeed([
        { at: "2026-12-29T10:00:00.000Z", who: "person", text: "Count the lines too." },
      ]),
  }),
);

const askFor = ({ server }: OpenApp, workId: string) =>
  Effect.map(server.askWorkflow({ workId, words: "Count them", by: null }), ({ chatId }) => chatId);

/** The lines of the log that change the drawing of a run. */
const plansOf = ({ eventsOf }: OpenApp, runId: string) =>
  Effect.map(eventsOf(runId), (events) =>
    events.filter((event) => /"type":"(planChanged|wentOn)"/.test(JSON.stringify(event))),
  );

/** The agent reads the drawing of the run and proposes one more command after the last step. */
const proposes = Effect.fnUntraced(function* (
  { server, reading, proposing }: OpenApp,
  { workId, chatId, file }: { workId: string; chatId: string; file: string },
) {
  yield* reading.drawing(chatId, { path: "first" });
  const { proposals: before } = yield* server.listProposals({ workId });
  const stays = [...drawn, ...before.map((_, index) => ({ id: `count-${index}` }))];
  const last = stays.at(-1)?.id ?? "";
  const command = `echo once >> ${file}`;
  const id = `count-${before.length}`;
  const count = {
    kind: "check",
    id,
    name: `Count for the ${before.length + 1}. time`,
    command,
    after: [last],
  };
  const workflow = { steps: [...stays.map((step) => ({ id: step.id })), count] };
  yield* proposing.propose(chatId, { agent: "claude", workflow, why: "You asked for it." });
  const { proposals } = yield* server.listProposals({ workId });
  const [{ proposalId } = { proposalId: "" }] = proposals;
  const proposal = yield* server.showProposal({ proposalId });
  expect(proposal.can?.commands.map((one) => one.command)).toEqual([command]);
  return { proposalId, seen: proposal.can?.seen ?? "" };
});

it.live(
  "runs its commands only after the press, once, before and after the end of a run",
  () =>
    Effect.gen(function* () {
      const { told, open } = yield* makePlace(agents, layerSomebodyAsks);
      yield* open((app) =>
        Effect.gen(function* () {
          const { server, until } = app;
          const { workId, runId } = yield* startWork(app, drawn);
          yield* until(workId, "first", ({ requests }) => requests.length > 0);
          const chatId = yield* askFor(app, workId);
          const [folder = ""] = foldersOf(told);
          // Without the ends of the lines: `echo` writes "once \r\n" on Windows.
          const wordsOf = (file: string) =>
            NodeFS.existsSync(`${folder}/${file}`)
              ? NodeFS.readFileSync(`${folder}/${file}`, "utf8").trim().split(/\s+/u)
              : null;

          const first = yield* proposes(app, { workId, chatId, file: "first.txt" });
          expect(yield* plansOf(app, runId)).toEqual([]);
          // Two windows of the person at once.
          yield* Effect.all([server.applyProposal(first), server.applyProposal(first)], {
            concurrency: "unbounded",
          });
          expect(wordsOf("first.txt")).toBeNull();
          yield* sayYes(app, workId, "first");
          yield* until(workId, "first", (run) => isOver(run) && run.steps.length === 4);
          expect(wordsOf("first.txt")).toEqual(["once"]);

          const second = yield* proposes(app, { workId, chatId, file: "second.txt" });
          expect((yield* until(workId, "first", () => true)).state).toBe("done");
          expect(wordsOf("second.txt")).toBeNull();
          yield* server.applyProposal(second);
          yield* until(workId, "first", (run) => isOver(run) && run.steps.length === 5);
          expect(wordsOf("second.txt")).toEqual(["once"]);
          expect(wordsOf("first.txt")).toEqual(["once"]);

          expect(yield* plansOf(app, runId)).toMatchObject([
            { event: { type: "planChanged", proposedBy: "claude", words: "" } },
            { event: { type: "wentOn", proposedBy: "claude", words: "" } },
          ]);
        }),
      );
      // The agent that built was not asked again, and nobody else was.
      expect(told).toHaveLength(1);
    }).pipe(onThisComputer),
  slow,
);
