// The tab "Runs": all runs of a work, how each began, what came of it, and whether it is in the folder.
import { CallError, type RunInList } from "@combraton/drawing/views";
import { fiveRuns } from "@combraton/web/examples/older-runs.ts";
import { describe, expect, it } from "vite-plus/test";

import { liveExample } from "./liveExample";
import { list, listed, radius, row, tab, workflow } from "./runsExample";

const textOf = (element: Element) => (element.textContent ?? "").replace(/\s+/g, " ").trim();
const rows = () => [...list.element().querySelectorAll("button")].map(textOf);
const signOf = (number: number) => row(number).element().querySelector("[data-sign]");

describe("the list", () => {
  it("has every run, the newest first, with its state, its result and where it is", async () => {
    await using _screen = await liveExample("runs").show(listed);
    await expect.element(row(5)).toBeVisible();
    expect(textOf(tab.element())).toBe("Runs5, 5 runs");
    expect(rows()).toHaveLength(5);
    expect(rows()[0]).toMatch(
      /^Run 5 Working 24 Dec.*, \d\d:\d\d “Build the retry queue” is working Not in your folder$/,
    );
    expect(rows()[1]).toMatch(
      /^Run 4 Finished .* passed\. In your folder since 24 Dec.*, \d\d:\d\d$/,
    );
    expect(rows()[2]).toMatch(
      /^Run 3 Failed .*“Notification tests” failed with exit code 1\. Started on schedule · Not in your folder$/,
    );
    expect(rows()[3]).toMatch(
      /^Run 2 Stopped .* You ended it while “Build the retry queue” was at work\. Started by you, from “Build the retry queue” of run 1 · Not in your folder$/,
    );
    expect(rows()[4]).toMatch(/^Run 1 Finished .*Started on schedule · Nothing to merge$/);
    await expect.element(row(5)).toHaveAttribute("aria-current", "true");
  });

  it("gives a stopped run a square, and every other one a round sign", async () => {
    await using _screen = await liveExample("runs").show(listed);
    await expect.element(row(2)).toBeVisible();
    expect(radius(signOf(2))).toBe("2px");
    for (const number of [1, 3, 4, 5]) {
      expect(parseFloat(radius(signOf(number)))).toBeGreaterThan(9);
    }
  });

  it("follows the run at work, and says when it needs the person", async () => {
    const live = liveExample("runs");
    await using _screen = await live.show(listed);
    await expect.element(row(5)).toBeVisible();
    live.change((run) => ({ ...run, now: "Something else happens" }));
    await expect.element(row(5).getByText("Something else happens")).toBeVisible();
    live.change((run) => ({ ...run, state: "paused" }));
    await expect.element(row(5).getByText("Paused")).toBeVisible();
  });

  it("says of a run with two paths what came of each, and that a copy was removed", async () => {
    const [path] = fiveRuns.at(-1)!.paths;
    const both: RunInList = {
      number: 1,
      paths: [
        { ...path!, changes: "removed" },
        { ...path!, runId: "runs-other", path: "second", changes: "unknown" },
      ],
    };
    const calls = { listRuns: async () => ({ runs: [...fiveRuns.slice(0, 4), both] }) };
    await using _screen = await liveExample("runs", () => calls).show(listed);
    await expect.element(row(5)).toBeVisible();
    expect(rows()[4]).toMatch(/^Run 1, first path .*Not in your folder, and its copy was removed$/);
    expect(rows()[5]).toMatch(
      /^Run 1, new path .*Nobody can tell whether it has changes that are not in your folder$/,
    );
  });

  it("says nothing about who began a run where the server does not know it", async () => {
    const runs = fiveRuns.map(({ number, paths }): RunInList => ({ number, paths }));
    const calls = { listRuns: async () => ({ runs }) };
    await using _screen = await liveExample("runs", () => calls).show(listed);
    await expect.element(row(5)).toBeVisible();
    expect(rows()).toHaveLength(5);
    expect(rows()[2]).toMatch(/failed with exit code 1\. Not in your folder$/);
    for (const text of rows()) {
      expect(text).not.toMatch(/started|began|schedule|by you|by a|by hand|not known|unknown/i);
    }
  });

  it("holds fifty runs, which scroll while the head stays", async () => {
    const [newest, old] = fiveRuns;
    const pathsOf = (number: number) =>
      old!.paths.map((path) => ({ ...path, runId: `runs-run-${number}` }));
    const many = Array.from({ length: 49 }, (_, at): RunInList => {
      const number = 49 - at;
      return { number, paths: pathsOf(number) };
    });
    const runs = [{ ...newest!, number: 50 }, ...many];
    const live = liveExample("runs", () => ({ listRuns: async () => ({ runs }) }));
    await using _screen = await live.show(listed);
    await expect.element(row(50)).toBeVisible();
    expect(rows()).toHaveLength(50);
    row(1).element().scrollIntoView();
    await expect.element(row(1)).toBeInViewport();
    await expect.element(tab).toBeInViewport({ ratio: 1 });
  });

  it("says why it is not there, and asks again", async () => {
    let isBroken = true;
    const listRuns = async () => {
      if (isBroken) {
        throw new CallError({
          reason: "failed",
          message: "The list could not be read.",
          nextAction: "Try again.",
        });
      }
      return { runs: fiveRuns };
    };
    await using _screen = await liveExample("runs", () => ({ listRuns })).show(listed);
    const problem = workflow.getByText("The list could not be read.");
    await expect.element(problem).toBeVisible();
    isBroken = false;
    await workflow.getByRole("button", { name: "Try again" }).click();
    await expect.element(row(4)).toBeVisible();
    await expect.element(problem).not.toBeInTheDocument();
  });

  it("has nothing in it before the first run, and leads to the command", async () => {
    // On a phone the panel covers the card that shows the command, so nobody has read it yet.
    await using _screen = await liveExample("draft").show(listed, 390, 700);
    await expect
      .element(workflow.getByRole("heading", { name: "This work has not run yet" }))
      .toBeVisible();
    expect(textOf(tab.element())).toBe("Runs");
    await workflow.getByRole("button", { name: "Read the 1 command before you run" }).click();
    await expect
      .element(workflow.getByRole("tab", { name: "Plan", exact: true }))
      .toHaveAttribute("aria-selected", "true");
  });
});

describe("the head", () => {
  it("has the number of the run only where there is more than one", async () => {
    await using _screen = await liveExample("result").show();
    const words = workflow.getByText("Finished, 7 of 7 steps", { exact: true });
    await expect.element(words).toBeVisible();
    await expect.poll(() => textOf(tab.element())).toBe("Runs1, 1 run");
    await expect.element(words).toBeVisible();
  });

  it("names the run at work", async () => {
    await using _screen = await liveExample("runs").show();
    const words = "Run 5. “Build the retry queue” is working";
    await expect.element(workflow.getByText(words)).toBeVisible();
  });
});
