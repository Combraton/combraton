import type { RunEvent } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as NodeServices from "@effect/platform-node/NodeServices";

import { receiptOf } from "../src/receipt.ts";
import {
  answers,
  asks,
  checked,
  ended,
  numbered,
  reviewed,
  runRecord,
  started,
  workflow,
} from "./examples.ts";
import { makeTestPlace, projectId, watchUntil } from "./testkit.ts";

const receipt = (events: readonly RunEvent[]) =>
  receiptOf(runRecord(), numbered(events), ["login.ts"]);
const passed = [
  ...reviewed,
  started("tests"),
  checked(0, "Tests  38 passed (38)"),
  started("decide"),
  asks,
  answers(0),
];
const finished: RunEvent = { type: "finished" };
const over: RunEvent = { type: "ended" };

describe("the receipt", () => {
  it("says what was done and proved, and how long it took", () => {
    expect(receipt([...passed, finished])).toEqual({
      runId: "run-1",
      asked: "The login fails on Sundays.",
      done: [
        { name: "Mend the login", line: "build is ready" },
        { name: "Review the change", line: "Approved: All good" },
        { name: "Your decision", line: "You chose “Keep it”." },
      ],
      proved: [{ name: "Login tests", command: "npm test", line: "38 tests passed." }],
      notProved: [],
      decisions: [],
      files: ["login.ts"],
      cost: 0.25,
      costMissingFor: ["claude"],
      milliseconds: 10 * 60_000,
      mergedAt: null,
    });
  });

  it("never counts an approval as proof", () => {
    const { proved, notProved } = receipt([...reviewed, over]);
    expect(proved).toEqual([]);
    expect(notProved).toEqual([
      "An agent approved what “Mend the login” changed, but no command checked it.",
      "“Login tests” did not run.",
      "“Your decision” did not run.",
    ]);
  });

  it("names what changed after the last command passed", () => {
    const later = [...passed, started("build", 2), ended("build", { changedFiles: ["a.ts"] }, 2)];
    expect(receipt([...later, finished]).notProved).toEqual([
      "Nothing checked what “Mend the login” changed.",
      "“Login tests” passed before the last change.",
    ]);
  });

  it("does not count what changed while the command was at work", () => {
    const meanwhile = [
      started("build"),
      started("tests"),
      ended("build", { changedFiles: ["a.ts"] }),
      checked(0),
    ];
    expect(receipt(meanwhile).notProved.slice(0, 1)).toEqual([
      "Nothing checked what “Mend the login” changed.",
    ]);
    expect(receipt(meanwhile).notProved).toContain("“Login tests” passed before the last change.");
  });

  it("names every step that did not come to its end", () => {
    const stopped = ended("build", { outcome: "stopped", changedFiles: ["login.ts"] });
    expect(receipt([started("build"), stopped, over]).notProved).toEqual([
      "“Mend the login” was stopped before its end.",
      "Nothing checked what “Mend the login” changed.",
      "“Review the change” did not run.",
      "“Login tests” did not run.",
      "“Your decision” did not run.",
    ]);
    const failed = ended("build", { outcome: "failed", reason: "No login" });
    expect(receipt([started("build"), failed, over]).notProved[0]).toBe(
      "“Mend the login” did not finish its work.",
    );
  });

  it("does not call a step of an open run one that never ran", () => {
    expect(receipt([...reviewed.slice(0, 2), started("review")]).notProved).toEqual([
      "Nothing checked what “Mend the login” changed.",
      "“Review the change” is not finished yet.",
      "“Login tests” has not run yet.",
      "“Your decision” has not run yet.",
    ]);
  });

  it("names the agent for a note that it says is from the person", () => {
    const note = { kind: "decision", by: "person", text: "Keep the old API", files: [] } as const;
    const events = [started("build"), ended("build", { notes: [note] }), finished];
    expect(receipt(events).decisions).toMatchObject([
      { text: "Keep the old API", by: "codex", confirmed: false },
    ]);
  });

  it("says that the person stopped a check", () => {
    const stopped = { type: "paused", stepId: "tests", why: "youStopped", text: "" } as const;
    const goOn = { type: "continued", stepId: "tests", redo: false, note: "" } as const;
    const events = [...reviewed, started("tests"), checked(null), stopped, goOn, finished];
    expect(receipt(events).notProved).toContain("“Login tests” was stopped before its end.");
  });

  it("says that a check failed and that a review did not approve", () => {
    const events = [
      ...reviewed.slice(0, 3),
      ended("review", { verdict: "sendBack" }),
      started("tests"),
      checked(1),
      started("decide"),
      answers(1),
      finished,
    ];
    expect(receipt(events).notProved).toEqual([
      "Nothing checked what “Mend the login” changed.",
      "“Review the change” did not approve the work.",
      "“Login tests” did not pass.",
    ]);
  });

  it("is not silent when nothing had to be proved", () => {
    const run = runRecord();
    const steps = workflow.steps.slice(0, 1);
    const plan = { ...run.plan, workflow: { ...workflow, steps, loops: [] } };
    const events = numbered([started("build"), ended("build"), finished]);
    expect(receiptOf({ ...run, plan }, events, []).notProved).toEqual([
      "No command checked this work.",
    ]);
  });
});

it.live("shows a step word for word, round by round, and keeps the receipt of an ended run", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const fs = yield* FileSystem.FileSystem;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const setup = { prepareCommand: null, copyFiles: [] };
        yield* server.saveProjectSetup({ projectId, setup });
        const from = { kind: "workflow", workflow } as const;
        const { workId } = yield* server.createWork({ projectId, goal: "", from, chatId: null });
        const { runId } = yield* server.startRun({ workId, seen: 1 });
        yield* watchUntil(server, workId, ({ runs }) => runs[0]?.now === "The next step starts.");
        const [order] = yield* place.runner.orders;
        const folder = order?.order === "start" ? order.input.folder : "";
        yield* fs.writeFileString(`${folder}/login.ts`, "new");
        const note = {
          kind: "decision",
          by: "agent",
          text: "Use UTC",
          files: ["login.ts"],
        } as const;
        const events: readonly RunEvent[] = [
          started("build"),
          { type: "agentRestarted", stepId: "build", round: 1, chatId: "chat-2", brief: "Again" },
          ended("build", { changedFiles: ["login.ts", "gone.ts"], notes: [note] }),
          started("tests"),
          checked(1, "It broke"),
          started("tests", 2),
          checked(0, "It works", 2),
          finished,
        ];
        for (const event of events) yield* place.runner.push(runId, event);
        yield* watchUntil(server, workId, ({ state }) => state === "done");

        const details = (stepId: string, round: number | null) =>
          server.stepDetails({ runId, stepId, round });
        expect(yield* details("build", null)).toMatchObject({
          round: 1,
          brief: "Again",
          command: null,
          changedFiles: [
            { path: "login.ts", how: "changed", patch: "-old\n+new" },
            { path: "gone.ts", how: "changed", patch: null },
          ],
          notes: [
            {
              memoryId: expect.stringMatching(/^[0-9a-f]{16}$/),
              kind: "decision",
              text: "Use UTC",
              by: "codex",
            },
          ],
          attempts: 2,
        });
        expect((yield* details("tests", 1)).command).toEqual({
          command: "npm test",
          exitCode: 1,
          output: "It broke",
          lastLines: { text: "It broke", isCut: false },
          startedAt: expect.any(String),
          endedAt: expect.any(String),
        });
        expect((yield* details("tests", null)).command?.output).toBe("It works");
        expect(yield* details("review", null)).toMatchObject({
          round: 0,
          brief: null,
          attempts: 0,
        });
        expect((yield* Effect.flip(details("tests", 3))).reason).toBe("notFound");
        expect((yield* Effect.flip(details("nothing", null))).reason).toBe("notFound");

        const first = yield* server.receipt({ runId });
        expect(first).toMatchObject({ files: ["login.ts"], decisions: [{ text: "Use UTC" }] });
        // What happens in the folder after the end is not the work of this run.
        yield* fs.writeFileString(`${folder}/later.ts`, "later");
        expect(yield* server.receipt({ runId })).toEqual(first);
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
