// No text of a run that a person reads holds a key, whoever wrote it. What agents get stays whole.
import type { RequestAnswer, RunView } from "@combraton/drawing/views";
import type { RunEvent } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";

import { roundsIn } from "../src/chat-rounds.ts";
import type { ByAgent } from "../src/records.ts";
import { inList } from "../src/run-list.ts";
import { linesOf } from "../src/run-log.ts";
import { progressOf, runView } from "../src/view.ts";
import { shownRun, workRow, workView } from "../src/work-view.ts";
import {
  answers as chooses,
  asks as asked,
  checked,
  ended,
  numbered,
  permission,
  runRecord,
  sentBack,
  started,
  workflow,
  workRecord,
} from "./examples.ts";

const choice = chooses(1);

// Put together here, so that no file of ours holds anything that looks like a real key.
const key = ["sk", "ant", "Zq7Vn2Kdabcdefghijklmnopqrstuvwx"].join("-");
const secret = `it broke with ${key} in it`;

const says = { result: secret, said: secret, notChecked: [secret] };
const asks: RunEvent = {
  type: "agentAsked",
  requestId: "question-1",
  stepId: "build",
  chatId: "chat-build",
  title: secret,
  answers: [{ say: secret, about: secret }],
};
const paused = (stepId: string, why: "agentFailed" | "loopLimit" | "checkFailed"): RunEvent => ({
  type: "paused",
  stepId,
  why,
  text: secret,
});
const failed = ended("build", { outcome: "failed", why: "agentFailed", reason: secret });
const wantsMore = { ...says, verdict: "sendBack", mustChange: secret } as const;

/** Runs whose events carry the key wherever an agent, a program or a provider can write. */
const runs: Readonly<Record<string, readonly RunEvent[]>> = {
  "an agent that ended with an error": [started("build"), failed, paused("build", "agentFailed")],
  "a question of an agent, and its answer": [
    started("build"),
    asks,
    { type: "agentAnswered", requestId: "question-1", answer: secret },
    { type: "changesUndone", stepId: "build", files: [`${key}.ts`] },
    ended("build", says),
  ],
  "a loop that used its rounds": [
    started("build"),
    ended("build", says),
    started("review"),
    ended("review", wantsMore),
    sentBack("review", 1),
    paused("review", "loopLimit"),
  ],
  "a check that failed": [
    started("build"),
    ended("build", says),
    started("review"),
    ended("review", { ...says, verdict: "approved" }),
    started("tests"),
    checked(1, secret),
    paused("tests", "checkFailed"),
  ],
  "a run to its end": [
    started("build"),
    ended("build", says),
    started("review"),
    ended("review", { ...says, verdict: "approved" }),
    { type: "finished" },
  ],
};

const withNames = { ...workflow, steps: workflow.steps.map((one) => ({ ...one, name: secret })) };

/** The run after each of its events, one after the other. */
const viewsOf = (events: readonly RunEvent[]): readonly RunView[] =>
  events.map((_event, index) => runView(runRecord(), numbered(events.slice(0, index + 1))));

describe("a run whose events carry a key", () => {
  it.each(Object.keys(runs))("shows it nowhere after %s, in no text of its view", (name) => {
    const views = viewsOf(runs[name]!);
    expect(JSON.stringify(views)).toContain("it broke with");
    for (const view of views) expect(JSON.stringify(view)).not.toContain(key);
  });

  it.each(Object.keys(runs))("shows it in no row and no list after %s", (name) => {
    const events = numbered(runs[name]!);
    const run = runRecord({ view: runView(runRecord(), events) });
    const work = { ...workRecord, title: secret };
    const view = workView(work, [run]);
    const named = { ...view, runs: view.runs.map((one) => ({ ...one, workflow: withNames })) };
    const rows = [view, workRow(work, named), inList([run])];
    expect(JSON.stringify(rows)).not.toContain(key);
  });

  it("does not show it in a view that was saved before the app hid it", () => {
    const { view } = runRecord({ view: runView(runRecord(), numbered(runs["a run to its end"]!)) });
    const [build, ...others] = view!.steps;
    const old = { ...view!, now: secret, steps: [{ ...build!, line: secret }, ...others] };
    const shown = shownRun(runRecord({ view: old }), "");
    expect(shown.now).toContain("it broke with");
    expect(JSON.stringify(shown)).not.toContain(key);
  });

  it("leaves the command of a permission whole, because the person says yes to it", () => {
    const asked = { ...permission, detail: `curl -H ${key}` };
    const [request] = runView(runRecord(), numbered([started("build"), asked])).requests;
    expect(request).toMatchObject({ kind: "permission", detail: `curl -H ${key}` });
  });

  it("still gives it to the agents after it", () => {
    const { progress } = progressOf(runRecord(), numbered(runs["a run to its end"]!));
    expect(progress.steps.get("build")?.line).toBe(secret);
    expect(progress.lastWords.get("build")).toBe(secret);
  });
});

describe("the log of all steps of a run whose events carry a key", () => {
  const answered = (answer: RequestAnswer): RunEvent => ({
    type: "answered",
    requestId: "request-2",
    stepId: "decide",
    answer,
  });
  const goesOn = (redo: boolean): RunEvent => ({
    type: "continued",
    stepId: "build",
    redo,
    note: secret,
  });
  const back = { ...sentBack("review", 2), note: secret } as RunEvent;
  const again = [back, started("build", 2)];
  const all: readonly RunEvent[] = [
    ...Object.values(runs)
      .flat()
      .filter(({ type }) => type !== "finished"),
    goesOn(true),
    goesOn(false),
    ...again,
    asked,
    answered({ kind: "sendBack", note: secret }),
    answered({ kind: "say", text: secret }),
    { type: "changesUndone", stepId: "review", files: [`${key}.ts`] },
  ];

  it("shows it in no line", () => {
    const lines = linesOf(runRecord(), numbered(all)).map(({ event }) => event);
    const kinds = ["round", "check", "asked", "answered", "undone", "paused", "continued"];
    expect(new Set(lines.map(({ type }) => type))).toEqual(new Set(kinds));
    expect(lines.filter((line) => JSON.stringify(line).includes("it broke with"))).toHaveLength(9);
    expect(JSON.stringify(lines)).not.toContain(key);
  });

  it("leaves the command whole that the person allowed or refused, also when it is taken back", () => {
    const asks = { ...permission, detail: `curl -H ${key}` };
    const says = (allowed: boolean): RunEvent => ({
      type: "permissionAnswered",
      requestId: asks.requestId,
      allowed,
    });
    const back: RunEvent = { type: "permissionTakenBack", requestId: asks.requestId };
    const events = [started("build"), asks, says(true), back, asks, says(false)];
    const lines = linesOf(runRecord(), numbered(events)).map(({ event }) => event);
    expect(lines).toMatchObject([
      { text: `Allowed: curl -H ${key}` },
      { text: `Took back for this run: curl -H ${key}` },
      { text: `Did not allow: curl -H ${key}` },
    ]);
  });

  it("does not show it in the reason of a later round, in the chat either", () => {
    const events = numbered([started("build"), started("review"), ...again]);
    const rounds = JSON.stringify(roundsIn(runRecord(), events, new Set(["build"])));
    expect(rounds).toContain("it broke with");
    expect(rounds).not.toContain(key);
  });
});

describe("a question that speaks of keys", () => {
  const title = "Which token: short or long lived?";
  const about = "Password: the person types it again";
  const answers = [{ say: "Token: short", about }, { say: "Token: long" }];
  const wonders = { ...asks, title, answers } as const;

  it("stays readable with its answers, wherever it stands", () => {
    const events = numbered([started("build"), wonders]);
    const view = runView(runRecord(), events);
    expect(view.requests).toMatchObject([{ title, answers }]);
    expect(view.steps[0]?.line).toBe(title);
    // As it is read again from what was saved.
    expect(shownRun(runRecord({ view }), "").requests).toMatchObject([{ title, answers }]);
    const said: RunEvent = {
      type: "agentAnswered",
      requestId: "question-1",
      answer: "Token: long",
    };
    const after = runView(runRecord(), numbered([started("build"), wonders, said]));
    expect(after.answered).toMatchObject([{ title, answer: "Token: long" }]);
  });

  it("stays readable where the drawing asks it", () => {
    const steps = workflow.steps.map((step) =>
      step.kind === "question"
        ? {
            ...step,
            question: title,
            answers: answers.map(({ say }) => ({ say, then: "continue" as const })),
          }
        : step,
    );
    const run = runRecord({ plan: { ...runRecord().plan, workflow: { ...workflow, steps } } });
    const lineOf = (events: readonly RunEvent[]) =>
      runView(run, numbered(events)).steps.find(({ stepId }) => stepId === "decide")?.line;
    expect(lineOf([asked])).toBe(title);
    expect(lineOf([asked, choice])).toBe("You chose “Token: long”.");
    const lines = linesOf(run, numbered([asked, choice])).map(({ event }) => event);
    expect(lines).toMatchObject([{ text: title }, { text: "Token: long" }]);
  });

  it("never offers two answers that read the same", () => {
    const other = key.replace("Zq7", "Yp6");
    const offers = [`Use ${key}`, `Use ${other}`, "Use none"].map((say) => ({ say }));
    const events = numbered([started("build"), { ...wonders, answers: offers }]);
    const says = (view: RunView) =>
      view.requests.flatMap((one) => (one.kind === "agentQuestion" ? (one.answers ?? []) : []));
    const view = runView(runRecord(), events);
    const shown = [{ say: "Use [hidden] (1)" }, { say: "Use [hidden] (2)" }, { say: "Use none" }];
    expect(says(view)).toEqual(shown);
    expect(says(shownRun(runRecord({ view }), ""))).toEqual(shown);
  });
});

describe("a drawing that no agent could make", () => {
  it("does not show the key in the words of its provider", () => {
    const byAgent: ByAgent = {
      drawingId: "drawing-1",
      agent: "codex",
      model: null,
      words: "",
      chatId: null,
      startedAt: workRecord.createdAt,
      copies: [],
      trouble: { message: secret, nextAction: "Try again." },
    };
    const work = { ...workRecord, workflow: null, drawingState: "couldNotDraw", byAgent } as const;
    const view = workView(work, []);
    const rows = JSON.stringify([view, workRow(work, view)]);
    expect(rows).toContain("it broke with");
    expect(rows).not.toContain(key);
  });
});
