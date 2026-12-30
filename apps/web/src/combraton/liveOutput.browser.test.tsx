// What the command of a check prints while it works, in the panel of its step.
import type { CheckNow, RunView, StepView } from "@combraton/drawing/views";
import { connectionLost } from "@combraton/web";
import { checkNow } from "@combraton/web/examples/checks.ts";
import { describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { aMoment, liveExample } from "./liveExample";

const printed = page.getByRole("region", { name: "What it prints" });
const lines = (count: number) => Array.from({ length: count }, (_, at) => `line ${at + 1}.`);

// A check at work whose lines the test sends itself. `watching` counts who listens now.
function atWork(first: CheckNow = checkNow([])) {
  const listeners = new Set<(now: CheckNow) => void>();
  const problems = new Set<() => void>();
  let last = first;
  let isQuiet = false;
  const live = liveExample("check-quiet", () => ({
    watchCheck: (_input, onUpdate, onProblem) => {
      const lose = () => onProblem(connectionLost());
      listeners.add(onUpdate);
      problems.add(lose);
      if (!isQuiet) onUpdate(last);
      return () => {
        listeners.delete(onUpdate);
        problems.delete(lose);
      };
    },
  }));
  return {
    live,
    watching: () => listeners.size,
    send: (now: CheckNow) => {
      last = now;
      listeners.forEach((listener) => listener(now));
    },
    lose: () => problems.forEach((problem) => problem()),
    /** From now on nobody who begins to listen gets an answer. */
    beQuiet: () => void (isQuiet = true),
  };
}

/** The run with its tests changed. */
const testsAre =
  (change: Partial<StepView>) =>
  (run: RunView): RunView => ({
    ...run,
    steps: run.steps.map((one) => (one.stepId === "tests" ? { ...one, ...change } : one)),
  });

const boxNow = () => {
  const { scrollTop, scrollHeight, clientHeight } = printed.element();
  return { top: scrollTop, left: scrollHeight - scrollTop - clientHeight };
};

describe("the output of a check at work", () => {
  it("says that nothing came yet, and then shows each line as it comes", async () => {
    const { live, send } = atWork();
    await using screen = await live.show({ stepId: "tests" });
    await expect.element(printed.getByText("No output yet.")).toBeVisible();
    send(checkNow(["line 1.", "line 2."]));
    await expect.element(printed.getByText("line 2.")).toBeVisible();
    await expect.element(screen.getByText("2 lines", { exact: true })).toBeVisible();
    await expect.element(printed.getByText("The next line will stand here.")).toBeVisible();
    await expect.element(printed.getByText("No output yet.")).not.toBeInTheDocument();
  });

  it("keeps the newest line in sight, and stands still while the person reads above", async () => {
    const { live, send } = atWork(checkNow(lines(100)));
    await using screen = await live.show({ stepId: "tests" });
    await expect.element(screen.getByText("Following")).toBeVisible();
    await expect.poll(() => boxNow().left).toBeLessThan(8);
    send(checkNow(lines(110)));
    await expect.element(printed.getByText("line 110.")).toBeVisible();
    await expect.poll(() => boxNow().left).toBeLessThan(8);
    printed.element().scrollTop = 200;
    await expect.element(screen.getByText("You scrolled up")).toBeVisible();
    send(checkNow(lines(134)));
    const again = screen.getByRole("button", { name: "24 new lines. Follow again" });
    await expect.element(again).toBeVisible();
    expect(boxNow().top).toBe(200);
    await again.click();
    await expect.element(printed.getByText("line 134.")).toBeVisible();
    await expect.poll(() => boxNow().left).toBeLessThan(8);
    await expect.element(printed).toHaveFocus();
    await expect.element(again).not.toBeInTheDocument();
  });

  it("follows again when the person scrolls to the end, and counts nothing that it cannot", async () => {
    const { live, send } = atWork(checkNow(lines(200), true));
    await using screen = await live.show({ stepId: "tests" });
    await expect.element(screen.getByText("The last 200 lines")).toBeVisible();
    printed.element().scrollTop = 100;
    await expect.element(screen.getByText("You scrolled up")).toBeVisible();
    send(checkNow(lines(230).slice(30), true));
    await expect
      .element(screen.getByRole("button", { name: "New lines. Follow again" }))
      .toBeVisible();
    printed.element().scrollTop = printed.element().scrollHeight;
    await expect.element(screen.getByText("Following")).toBeVisible();
    await expect.element(printed.getByText("line 230.")).toBeVisible();
  });

  it("reads no new line aloud", async () => {
    const { live } = atWork(checkNow(lines(3)));
    await using _screen = await live.show({ stepId: "tests" });
    await expect.element(printed.getByText("line 3.")).toBeVisible();
    expect(printed.element().closest("[aria-live], [role=log], [role=status]")).toBeNull();
  });

  it("is asked for only while its panel is open", async () => {
    const { live, watching } = atWork(checkNow(lines(3)));
    await using screen = await live.show();
    await aMoment();
    expect(watching()).toBe(0);
    await screen.getByRole("button", { name: /^Notification tests\./ }).click();
    await expect.poll(watching).toBe(1);
    await screen.getByRole("button", { name: /^Review the change\./ }).click();
    await expect.poll(watching).toBe(0);
  });

  it("keeps the last lines when the connection is lost, and says so", async () => {
    const { live, lose, send } = atWork(checkNow(lines(3)));
    await using screen = await live.show({ stepId: "tests" });
    await expect.element(printed.getByText("line 3.")).toBeVisible();
    lose();
    await expect.element(screen.getByText("Not connected")).toBeVisible();
    await expect.element(printed.getByText("line 3.")).toBeVisible();
    send(checkNow(lines(4)));
    await expect.element(screen.getByText("Following")).toBeVisible();
  });

  it("shows how it ended when the step is over", async () => {
    const { live, send } = atWork(checkNow(lines(3)));
    await using screen = await live.show({ stepId: "tests" });
    await expect.element(printed.getByText("line 3.")).toBeVisible();
    live.change(testsAre({ state: "done" }));
    send({ atWork: null });
    await expect.element(screen.getByText("It ended with exit code 0.")).toBeVisible();
    await expect.element(printed.getByText("Tests 38 passed (38)")).toBeVisible();
    await expect.element(screen.getByText("Following")).not.toBeInTheDocument();
  });

  it("leaves a person who reads further up where they are when it ends", async () => {
    const { live, send } = atWork(checkNow(lines(100)));
    await using screen = await live.show({ stepId: "tests" });
    await expect.element(printed.getByText("line 100.")).toBeVisible();
    await expect.poll(() => boxNow().left).toBeLessThan(8);
    printed.element().scrollTop = 200;
    await expect.element(screen.getByText("You scrolled up")).toBeVisible();
    live.change(testsAre({ state: "done" }));
    send({ atWork: null });
    await expect.element(screen.getByText("It ended with exit code 0.")).toBeVisible();
    await aMoment();
    expect(boxNow().top).toBe(200);
    await expect.element(printed.getByText("line 15.")).toBeInViewport();
    await expect.element(screen.getByText(/It keeps running/)).not.toBeInTheDocument();
    await screen.getByRole("button", { name: "It has ended. Go to its end" }).click();
    await expect.element(printed.getByText("Tests 38 passed (38)")).toBeVisible();
    await expect.element(printed).toHaveFocus();
  });

  it("begins a new round empty, and not with the lines of the last one", async () => {
    const { live, beQuiet } = atWork(checkNow(lines(3)));
    await using _screen = await live.show({ stepId: "tests" });
    await expect.element(printed.getByText("line 3.")).toBeVisible();
    // The step ends before the page hears that its command did.
    live.change(testsAre({ state: "failed" }));
    await expect.element(printed.getByText("Tests 38 passed (38)")).toBeVisible();
    // The server takes its time with the first answer of the second round.
    beQuiet();
    live.change(testsAre({ state: "working", round: 2 }));
    await expect.element(printed.getByText("No output yet.")).toBeVisible();
    expect(printed.element().textContent).not.toContain("line 3.");
  });

  it("does not show how the first round ended while the end of the second one is on its way", async () => {
    const answer = Promise.withResolvers<void>();
    let round = 1;
    const live = liveExample("check-quiet", (base) => ({
      stepDetails: async (input) => {
        const details = await base.stepDetails(input);
        const asked = input.round ?? round;
        if (asked === 2) await answer.promise;
        const command = details.command && { ...details.command, exitCode: asked === 2 ? 0 : 1 };
        return { ...details, round: asked, command };
      },
    }));
    await using screen = await live.show({ stepId: "tests" });
    live.change(testsAre({ state: "failed" }));
    const first = screen.getByText("It ended with exit code 1.");
    await expect.element(first).toBeVisible();
    // The page hears of the second round only when it is over.
    round = 2;
    live.change(testsAre({ state: "done", round: 2 }));
    await expect.element(first).not.toBeInTheDocument();
    await expect.element(screen.getByText("It did not run in this round.")).not.toBeInTheDocument();
    answer.resolve();
    await expect.element(screen.getByText("It ended with exit code 0.")).toBeVisible();
  });

  it("is not asked for while nobody looks at the page", async () => {
    const { live, watching } = atWork(checkNow(lines(3)));
    await using _screen = await live.show({ stepId: "tests" });
    await expect.poll(watching).toBe(1);
    const seen = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    await expect.poll(watching).toBe(0);
    // What it knew stays, for the moment when the person comes back.
    await expect.element(printed.getByText("line 3.")).toBeVisible();
    seen.mockRestore();
    document.dispatchEvent(new Event("visibilitychange"));
    await expect.poll(watching).toBe(1);
  });

  it("copies what is on the screen", async () => {
    const { live } = atWork(checkNow(lines(3)));
    await using screen = await live.show({ stepId: "tests" });
    await screen.getByRole("button", { name: "Copy what it printed" }).click();
    await expect.poll(() => live.sent).toEqual([{ call: "copyText", input: lines(3).join("\n") }]);
  });
});
