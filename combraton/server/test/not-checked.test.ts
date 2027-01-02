// What nobody looked at, told on the card, in the last sentence and under "Not proved".
import type { RunEvent, StepEnd } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";

import { takenEvents } from "../src/from-first-path.ts";
import { receiptOf } from "../src/receipt.ts";
import { runView } from "../src/view.ts";
import { checked, ended, numbered, runRecord, sentBack, started } from "./examples.ts";

const queue = "The queue on the server was not reachable";
const finished: RunEvent = { type: "finished" };
const passed = [started("tests"), checked(0, "Tests  38 passed (38)")];
const judged = (end: Partial<StepEnd>, ...later: readonly RunEvent[]): readonly RunEvent[] => [
  started("build"),
  ended("build", { changedFiles: ["login.ts"] }),
  started("review"),
  ended("review", { verdict: "approved", result: "All good", ...end }),
  ...later,
];
const viewOf = (events: readonly RunEvent[]) => runView(runRecord(), numbered(events));
const reviewOf = (events: readonly RunEvent[]) => viewOf(events).steps[1];
const notProvedOf = (events: readonly RunEvent[]) =>
  receiptOf(runRecord(), numbered(events), ["login.ts"]).notProved;

describe("a review that approved", () => {
  it.each([
    [
      "says first that not everything was checked, also when a command passed",
      { notChecked: [queue] },
      passed,
      "Approved, but not everything was checked: All good",
    ],
    [
      "says the same when no command passed",
      { notChecked: [queue] },
      [],
      "Approved, but not everything was checked: All good",
    ],
    [
      "keeps its own words when no command passed",
      { notChecked: [] },
      [],
      "Approved, no command checked it: All good",
    ],
    ["looks as always when nothing is open", { notChecked: [] }, passed, "Approved: All good"],
    [
      "does not say twice that it approved",
      { notChecked: [queue], result: "Approved. Two files read" },
      passed,
      "Approved, but not everything was checked: Two files read",
    ],
    [
      "has no empty words behind it",
      { notChecked: [queue], result: "Approved." },
      passed,
      "Approved, but not everything was checked",
    ],
  ] as const)("%s", (_, end, later, line) => {
    const events = judged(end, ...later, finished);
    expect(reviewOf(events)?.line).toBe(line);
    const { done } = receiptOf(runRecord(), numbered(events), []);
    expect(done).toContainEqual({ name: "Review the change", line });
  });

  it("has the words from before when it was never asked, and nothing is guessed from them", () => {
    const result = "No changes found. External queue remains unverified.";
    expect(reviewOf(judged({ result }))?.line).toBe("Approved, no command checked it");
    const old = judged({ result }, ...passed, finished);
    expect(reviewOf(old)?.line).toBe(`Approved: ${result}`);
    expect(reviewOf(old)).not.toHaveProperty("notChecked");
    expect(viewOf(old).now).toBe("Finished. “Login tests” passed.");
    expect(notProvedOf(old)).toEqual(["“Your decision” did not run."]);
  });
});

describe("what was not checked", () => {
  it("stands first under Not proved, in the words of each agent and with its step", () => {
    const events = [
      started("build"),
      ended("build", { changedFiles: ["login.ts"], notChecked: ["I did not try it on Windows."] }),
      started("review"),
      ended("review", { verdict: "approved", notChecked: [queue, "Who\nuses it?"] }),
      finished,
    ];
    expect(notProvedOf(events)).toEqual([
      "Not checked in “Mend the login”: I did not try it on Windows.",
      `Not checked in “Review the change”: ${queue}.`,
      "Not checked in “Review the change”: Who uses it?",
      "An agent approved what “Mend the login” changed, but no command checked it.",
      "“Login tests” did not run.",
      "“Your decision” did not run.",
    ]);
    expect(viewOf(events).steps[0]?.notChecked).toEqual(["I did not try it on Windows."]);
  });

  it("does not hide that no command ran", () => {
    const run = runRecord();
    const steps = run.plan.workflow.steps.slice(0, 1);
    const plan = { ...run.plan, workflow: { ...run.plan.workflow, steps, loops: [] } };
    const events = numbered([started("build"), ended("build", { notChecked: [queue] }), finished]);
    expect(receiptOf({ ...run, plan }, events, []).notProved).toEqual([
      `Not checked in “Mend the login”: ${queue}.`,
      "No command checked this work.",
    ]);
  });

  it("is in the last sentence, before what the commands say", () => {
    const view = viewOf(judged({ notChecked: [queue] }, ...passed, finished));
    expect(view.now).toBe("Finished. Not everything was checked. “Login tests” passed.");
  });

  it("goes when its step is done again", () => {
    const refused = ended("review", { verdict: "sendBack", notChecked: [queue] });
    const back = [
      started("build"),
      ended("build", { notChecked: ["The build of Windows"] }),
      started("review"),
      refused,
      sentBack("review", 2),
    ];
    const open = () => viewOf(back).steps.map(({ notChecked }) => notChecked);
    expect(open()).toEqual([undefined, [queue], undefined, undefined]);
    const again = [
      ...back,
      started("build", 2),
      ended("build", { notChecked: [] }, 2),
      started("review", 2),
    ];
    expect(viewOf(again).steps.some((step) => "notChecked" in step)).toBe(false);
  });

  it("does not come back when the next round breaks off", () => {
    const back = [
      started("build"),
      ended("build", { notChecked: ["The build of Windows"] }),
      started("review"),
      ended("review", { verdict: "sendBack" }),
      sentBack("review", 2),
    ];
    const text = "Codex could not start.";
    const breaksOff: RunEvent = { type: "paused", stepId: "build", why: "crashed", text };
    for (const events of [
      [...back, breaksOff],
      [...back, started("build", 2), breaksOff],
    ]) {
      expect(viewOf(events).steps[0]).toMatchObject({ state: "failed", line: text });
      expect(viewOf(events).steps[0]).not.toHaveProperty("notChecked");
    }
  });

  it("says how many files outside are not kept", () => {
    const events = [
      started("build"),
      ended("build", { madeLeftOut: 900 }),
      started("review"),
      ended("review", { verdict: "sendBack" }),
      sentBack("review", 2),
      started("build", 2),
      ended("build", { madeLeftOut: 1 }, 2),
      finished,
    ];
    expect(notProvedOf(events)).toContain(
      "“Mend the login” told of 901 more files outside of the project, and nobody kept their names.",
    );
  });

  it("stays with a step that a second path takes over", () => {
    const events = numbered(judged({ notChecked: [queue] }));
    const kept = ["build", "review"];
    const run = runRecord({ path: "second" });
    const plan = {
      ...run.plan,
      reused: kept.map((stepId) => ({ stepId, result: "", said: "", chatId: null })),
      taken: { files: { folder: "/runs/1", ref: "a" }, events: takenEvents(events, [], kept) },
    };
    const { steps } = runView({ ...run, plan }, []);
    expect(steps[1]).toMatchObject({
      reused: true,
      line: "Approved, but not everything was checked: All good",
      notChecked: [queue],
    });
  });
});
