// Every state in which a run can stand still: the bar leads to its question, and the question is
// there, with why, what to do next and the ways on. A state that is told nowhere would be the worst.
import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { liveExample } from "./liveExample";

const question = page.getByRole("region", { name: /^The run (waits|cannot go on)/ });
const decide = page.getByRole("button", { name: "Decide what to do" });

const judged = [
  "Send it back with this note",
  "Run the check again",
  "Go on without this proof",
  "End the run",
];
const againFirst = [...judged.slice(1), judged[0]!];
const usual = ["Continue", "Redo with a note", "End the run"];

// The name of the example, what the server says, what to do next, and the buttons in their order.
const states: ReadonlyArray<readonly [string, string, string, readonly string[]]> = [
  ["failed", "The tests still fail after 3 rounds", "The last lines go with it.", judged],
  [
    "loop-disagrees",
    "still wants changes after going back 2 times",
    "Keep failed messages for 30 days.",
    judged.map((words) => words.replace("check", "review").replace("proof", "approval")),
  ],
  ["check-not-run", "failed.", "A program that the command needs was not found", againFirst],
  ["stopped-check", "You stopped this step.", "The check did not finish", againFirst],
  ["cut-off-check", "The app was stopped while", "The check did not finish", againFirst],
  ["stopped", "You stopped this step.", "Continue goes on where it stopped.", usual],
  ["signed-out", "Codex is signed out.", "Sign in to Codex in the settings", ["Sign in", ...usual]],
  ["limit-reached", "Codex has reached its limit.", "The limit is reset at", usual],
  ["crashed", "Codex broke off", "Continue tries once more.", usual],
  ["restarted", "The app was restarted", "Continue goes on where the agent was.", usual],
  ["agent-failed", "Codex ended with an error.", "Continue tries again.", usual],
  [
    "no-result",
    "The agent ended without a result.",
    "Redo it with a note",
    ["Redo with a note", "Continue", "End the run"],
  ],
  ["folder-gone", "The folder of this run is gone.", "start the work again", ["End the run"]],
  [
    "prepare-failed",
    "npm install failed",
    "If the command is wrong, change it.",
    ["Change the command", "Try again", "End the run"],
  ],
];

const told = () => question.element().textContent;
const buttonsOf = (place: Element) =>
  [...place.querySelectorAll("button")]
    .filter((button) => button.checkVisibility())
    .map((button) => button.getAttribute("aria-label") ?? button.textContent);

describe("each state in which a run stands still", () => {
  it.each(states)("%s", async (example, why, next, buttons) => {
    await using _screen = await liveExample(example).show();
    await decide.click();
    await expect.element(question).toBeVisible();
    await expect.poll(told).toContain(why);
    await expect.poll(told).toContain(next);
    expect(buttonsOf(question.element())).toEqual(buttons);
    // It is asked at one place only, and nothing lies over the drawing.
    expect(question.elements()).toHaveLength(1);
  });

  it("a pause at no step after a restart", async () => {
    const live = liveExample("prepare-failed");
    live.change((run) => ({
      ...run,
      pause: run.pause && {
        ...run.pause,
        why: "restarted",
        text: "Combraton lost sight of this run.",
        output: null,
      },
    }));
    await using _screen = await live.show();
    await decide.click();
    await expect.poll(told).toContain("Try again, or end the run.");
    expect(buttonsOf(question.element())).toEqual(["Try again", "End the run"]);
  });

  it("a command that printed 300 lines, with the last one and the buttons in sight", async () => {
    const live = liveExample("prepare-failed");
    const output = Array.from({ length: 300 }, (_, at) => `npm error line ${at + 1}`).join("\n");
    live.change((run) => ({ ...run, pause: run.pause && { ...run.pause, output } }));
    await using screen = await live.show();
    const printed = screen.getByRole("region", { name: "What the command printed" });
    await expect.element(printed).toBeVisible();
    const box = printed.element();
    expect(box.clientHeight).toBeLessThanOrEqual(144);
    // The error usually stands at the end.
    expect(box.scrollTop + box.clientHeight).toBeGreaterThanOrEqual(box.scrollHeight - 1);
    const question = screen.getByRole("region", { name: "The run waits. What should happen now?" });
    const edge = question.element().getBoundingClientRect().bottom;
    for (const name of ["Change the command", "Try again", "End the run"]) {
      const button = question.getByRole("button", { name }).element().getBoundingClientRect();
      expect(button.bottom).toBeLessThanOrEqual(Math.min(edge, innerHeight));
    }
  });

  it.each([
    [1440, 900],
    [390, 844],
  ])("a cut-off check, with its remark as high as its text at %i × %i", async (width, height) => {
    await page.viewport(width, height);
    const live = liveExample("cut-off-check");
    await using screen = await live.show({ stepId: "tests" }, width, height);
    const remark = () => {
      const words = screen.container.querySelector("aside .bg-warning\\/8");
      if (!words?.parentElement) throw new Error("There is no remark.");
      return words.parentElement;
    };
    await expect.element(question).toBeVisible();
    const fold = question.getByRole("button", { name: "Decide" });
    if (fold.elements().length > 0) await fold.click();
    await expect.poll(() => remark().scrollHeight - remark().clientHeight).toBeLessThanOrEqual(0);
    expect(remark().clientHeight).toBeGreaterThan(40);
    // One that is very long scrolls, and leaves room for what the command printed.
    live.change((run) => ({
      ...run,
      steps: run.steps.map((step) =>
        step.stepId === "tests"
          ? { ...step, warning: "It may have done its work. ".repeat(80) }
          : step,
      ),
    }));
    await expect.poll(() => remark().scrollHeight).toBeGreaterThan(400);
    expect(remark().clientHeight).toBeLessThanOrEqual(128);
  });

  it("a merge that was cut off, after which there is only the end", async () => {
    const live = liveExample("stopped");
    const text = "The app was stopped during a merge.";
    live.change((run) => ({
      ...run,
      pause: run.pause && { ...run.pause, text, actions: ["end"] },
    }));
    await using _screen = await live.show();
    await decide.click();
    await expect.poll(told).toContain(text);
    expect(told()).not.toContain("Continue");
    expect(buttonsOf(question.element())).toEqual(["End the run"]);
  });

  it("a run that is paused once more by its end", async () => {
    const live = liveExample("stopped");
    live.change((run) => ({ ...run, pause: run.pause && { ...run.pause, why: "runEnded" } }));
    await using _screen = await live.show();
    await decide.click();
    await expect.poll(told).toContain("End the run once more");
  });
});

describe("the way to the question", () => {
  it("brings the keyboard to it where it is open already", async () => {
    await using _screen = await liveExample("failed").show({ stepId: "tests" });
    await expect.element(question).toBeVisible();
    await decide.click();
    await expect.element(question).toHaveFocus();
  });

  it("opens the hidden panel of the whole workflow for a pause at no step", async () => {
    await using screen = await liveExample("prepare-failed").show();
    await screen.getByRole("button", { name: "Hide this panel" }).click();
    await expect.element(question).not.toBeInTheDocument();
    await decide.click();
    await expect.element(question).toBeVisible();
    localStorage.removeItem("combraton.workflow-panel");
  });

  it("is on the page of all steps too", async () => {
    await using screen = await liveExample("failed").show({ page: "steps" });
    await screen.getByRole("button", { name: "Decide what to do" }).click();
    await expect.element(question).toBeVisible();
  });

  it("can be folded in a small window, to read what the check printed", async () => {
    await using screen = await liveExample("failed").show({ stepId: "tests" }, 900, 640);
    const goOn = screen.getByRole("button", { name: "Go on without this proof" });
    // What the check printed comes first, and the question is one line under it.
    await expect.element(screen.getByText(/× does not send twice/)).toBeVisible();
    await expect.element(question).toBeVisible();
    await expect.element(goOn).not.toBeInTheDocument();
    await question.getByRole("button", { name: "Decide" }).click();
    await expect.element(goOn).toBeInTheDocument();
    expect(question.element().clientHeight).toBeLessThanOrEqual(innerHeight / 2);
    await question.getByRole("button", { name: "Hide" }).click();
    await expect.element(goOn).not.toBeInTheDocument();
  });

  it("leaves half of the window to the step, with the first way on in sight", async () => {
    const live = liveExample("loop-disagrees");
    const long = "The goal says 6 hours, and the person said it twice. ".repeat(40);
    live.change((run) => ({
      ...run,
      pause: run.pause && {
        ...run.pause,
        sides: (run.pause.sides ?? []).map((side) => ({ ...side, text: long })),
      },
    }));
    await using screen = await live.show({ stepId: "review" });
    await expect.element(question).toBeVisible();
    const box = question.element().getBoundingClientRect();
    expect(box.height).toBeLessThanOrEqual(451);
    const send = screen.getByRole("button", { name: "Send it back with this note" }).element();
    expect(send.getBoundingClientRect().bottom).toBeLessThanOrEqual(box.bottom);
  });
});

it("leads from an ended run to its result, and names the receipt once", async () => {
  await using screen = await liveExample("result-ended").show();
  const receipt = screen.getByRole("button", { name: "See the receipt" });
  await expect.poll(() => receipt.elements()).toHaveLength(1);
  await expect.element(screen.getByRole("region", { name: "After the run" })).toBeVisible();
  await screen.getByRole("button", { name: /^Build the retry queue\./ }).click();
  await expect.element(screen.getByRole("button", { name: "See the result" })).toBeVisible();
  await expect.poll(() => receipt.elements()).toHaveLength(1);
});
