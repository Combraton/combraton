import type { PathName, RunView, StepView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { fakeHost } from "../../examples/fake-host.tsx";
import { works } from "../../examples/works.ts";
import { HostContext } from "../host.ts";
import { StepAbout } from "../step/status.tsx";
import { Card } from "./card.tsx";
import { spokenLabel } from "./cards.ts";
import { type BothPaths, bothPaths, cardsToSay, pathSays, twoRuns } from "./path-cards.ts";
import { spokenPath } from "./two-paths.ts";

type Change = (run: RunView) => RunView;
const bothOf = (name: string, change: Change = (run) => run): BothPaths => {
  const example = works.get(name);
  const work = example && { ...example, runs: example.runs.map(change) };
  const runs = work ? twoRuns(work) : null;
  if (!work || !runs) throw new Error(`There is no example "${name}" with two paths.`);
  return bothPaths(work, runs);
};
const cardAt = ({ cards }: BothPaths, key: string) => {
  const one = cards.find((card) => card.key === key);
  if (!one) throw new Error(`There is no card "${key}".`);
  return one;
};
// The words that are seen on a card.
const seenOn = ({ card, whose }: BothPaths["cards"][number]) =>
  renderToStaticMarkup(
    <HostContext value={fakeHost(() => undefined)}>
      <Card
        card={card}
        whose={whose}
        place={{ left: 0, top: 0, right: 220, bottom: 56 }}
        label=""
        draft={false}
        open={false}
        tabbable={false}
        onOpen={() => undefined}
        onFocus={() => undefined}
      />
    </HostContext>,
  ).replaceAll(/<[^>]+>/g, " ");

// Changes one step of one path.
const stepIs =
  (path: PathName, stepId: string, view: Partial<StepView>): Change =>
  (run) =>
    run.path !== path
      ? run
      : {
          ...run,
          steps: run.steps.map((one) => (one.stepId === stepId ? { ...one, ...view } : one)),
        };
const loudOf = ({ cards }: BothPaths) =>
  cards.filter(({ card }) => card.loud !== null).map(({ key }) => key);

describe("a step that both paths share", () => {
  it("keeps the word that a later note of the new path counts more than an answer", () => {
    const { card } = cardAt(bothOf("two-paths"), "window");
    expect(card.says).toBe("You chose 6 hours.");
    expect(card.warning).toBe("Your note for the new path came later and counts more there.");
    expect(spokenLabel(card, [])).toContain("Your note for the new path");
    const without = bothOf("two-paths", (run) =>
      run.branchedFrom ? { ...run, branchedFrom: { ...run.branchedFrom, note: " " } } : run,
    );
    expect(cardAt(without, "window").card.warning).toBeNull();
  });

  it("says its result, and never what the check of one path said of it", () => {
    // The new path begins after the work that a check of each path tests.
    const taken = stepIs("second", "build", { reused: true, startedAt: null, endedAt: null });
    for (const ended of [
      { state: "done", proved: true },
      { state: "failed", proved: false },
    ] as const) {
      const checked = stepIs("first", "tests", ended);
      const change: Change = (run) => taken(checked(run));
      const one = cardAt(bothOf("two-paths", change), "build");
      expect(one.whose).toBe("both");
      expect(one.card.state).toEqual({ word: "Finished", tone: "quiet" });
      expect(one.card.says).toBe(one.card.line);
      const example = works.get("two-paths");
      const runs = example?.runs.map(change) ?? [];
      const [run] = runs;
      const view = run?.steps.find(({ stepId }) => stepId === "build");
      if (!example || !run || !view) throw new Error("There is no first path.");
      const step = run.workflow.steps.find(({ id }) => id === "build");
      const of = { work: { ...example, runs }, run, view, step, who: "Codex" };
      const panel = (isBoth: boolean) =>
        renderToStaticMarkup(
          <HostContext value={fakeHost(() => undefined)}>
            <StepAbout {...of} {...{ isBoth }} />
          </HostContext>,
        );
      expect(panel(true)).not.toContain("Its check");
      // Alone on the drawing, the card of the first path says what its own check said.
      expect(panel(false)).toContain(ended.proved ? "Its check passed" : "Its check failed");
    }
  });

  it("is no proof for the new path when it is a check", () => {
    const one = cardAt(bothOf("paths-shared-check"), "lint");
    expect(one.whose).toBe("both");
    expect(one.card.state?.tone).toBe("quiet");
    expect(one.card.says).toBe("Passed on the first path");
    expect(seenOn(one)).toContain("Passed on the first path");
    expect(spokenLabel(one.card, [])).toMatch(/Passed on the first path.*not run on the new path/i);
  });

  it("says of every check that it was on the first path, however it ended there", () => {
    const ended = (view: Partial<StepView>) =>
      cardAt(
        bothOf("paths-shared-check", stepIs("first", "lint", { proved: false, ...view })),
        "lint",
      );
    const old = ended({ line: "Passed before the last change." });
    expect(old.card.says).toBe("Finished on the first path. Passed before the last change.");
    expect(old.card.state?.tone).toBe("quiet");
    const failed = ended({ state: "failed", line: "Two files are not in style." });
    expect(failed.card.says).toBe("Failed on the first path. Two files are not in style.");
    expect(failed.card.state?.tone).toBe("failed");
    const silent = ended({ state: "stopped", line: "" });
    expect(silent.card.says).toBe("Stopped on the first path");
    for (const { card, whose } of [old, failed, silent]) {
      expect(spokenLabel(card, [])).toMatch(/on the first path.*not run on the new path$/);
      expect(spokenPath(card, whose)).toBe("First path");
    }
    expect(spokenPath(cardAt(bothOf("two-paths"), "plan").card, "both")).toBe("Both paths");
  });
});

describe("the cards of two paths", () => {
  it("say to the eye too that the new path took a step over", () => {
    // The first path did the plan again after the branch, so each path has its own.
    const later = stepIs("first", "plan", { startedAt: "2026-12-24T11:30:00.000Z" });
    expect(seenOn(cardAt(bothOf("two-paths", later), "second:plan"))).toContain(
      "From the first path. One key",
    );
  });

  it("let no failure of the first path take the attention from the new one", () => {
    const failed = stepIs("first", "build", { state: "failed", line: "It broke." });
    expect(loudOf(bothOf("paths-both-work", failed))).toEqual(["second:build"]);
    expect(loudOf(bothOf("paths-question", failed))).toEqual(["second:window"]);
    expect(loudOf(bothOf("two-paths", failed))).toEqual(["first:build"]);
  });

  it("stand below the name of their path, which says how the first one is", () => {
    const state = (name: string, next: RunView["state"], endedAt: string | null) =>
      pathSays(
        bothOf(name, (run) => (run.path === "first" ? { ...run, state: next, endedAt } : run)).runs,
      );
    expect(state("paths-both-work", "running", null)).toEqual({
      first: "still working",
      second: "your change",
    });
    expect(state("paths-both-work", "needsYou", null).first).toBe("waits for you");
    expect(state("paths-both-work", "paused", null).first).toBe("paused");
    expect(state("two-paths", "done", "2026-12-24T10:30:00.000Z").first).toBe("kept as it was");
  });

  it("belong to the run of their path, and a shared one to the first", () => {
    const both = bothOf("two-paths");
    expect(cardAt(both, "plan").run).toBe(both.runs.first);
    expect(cardAt(both, "first:build").run).toBe(both.runs.first);
    expect(cardAt(both, "second:build").run).toBe(both.runs.second);
    expect(both.progress.steps.map(({ stepId }) => stepId)).toContain("second:build");
  });

  it("say on one line that a step is at work, and not only with a colour", () => {
    const working = bothOf("paths-both-work").cards.filter(
      ({ card, whose }) => card.state?.tone === "working" && whose !== "both",
    );
    expect(working.length).toBeGreaterThan(1);
    for (const one of working) expect(seenOn(one)).toContain(one.card.state?.word ?? "nothing");
  });

  it("let what waits for the person stand out alone", () => {
    const loud = bothOf("paths-question").cards.filter(({ card }) => card.loud !== null);
    expect(loud.map(({ key }) => key)).toEqual(["second:window"]);
  });

  it("are said aloud with the name of their path, unless both share the step", () => {
    const names = cardsToSay(bothOf("two-paths")).map(({ step }) => step.name);
    expect(names).toContain("Plan the retry rules");
    expect(names).toContain("First path, Build the retry queue");
    expect(names).toContain("New path, Build the retry queue");
  });
});
