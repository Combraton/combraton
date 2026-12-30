// No screen names a model or an effort that the agent does not get.
import type { Step } from "@combraton/drawing";
import type { RunView, StepView, WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { fakeHost } from "../../examples/fake-host.tsx";
import { callsOf } from "../../examples/fake-server.ts";
import { works } from "../../examples/works.ts";
import { WhoField } from "../compare/who-field.tsx";
import { CallsContext } from "../calls.ts";
import { type Host, HostContext, ProjectContext } from "../host.ts";
import { doneBy } from "../receipt/done-by.ts";
import { plainDrawing } from "../work/reading.ts";
import { WorkScreen } from "../work/work-screen.tsx";
import { EffortSelect } from "./effort-select.tsx";

const show = (page: React.ReactNode, change: Partial<Host> = {}) =>
  renderToStaticMarkup(
    <HostContext value={{ ...fakeHost(() => undefined), ...change }}>
      <CallsContext value={callsOf("done")}>
        <ProjectContext value="fernpost">{page}</ProjectContext>
      </CallsContext>
    </HostContext>,
    // React marks where one piece of text ends, which nobody sees.
  ).replaceAll("<!-- -->", "");

const work = (name: string): WorkView => {
  const found = works.get(name);
  if (!found) throw new Error(`There is no example "${name}".`);
  return found;
};
const withEffort = (steps: readonly Step[]) =>
  steps.map((step) => ("agent" in step ? { ...step, effort: "max" } : step));

/** The page of a step whose drawing asks for the effort Max: the review, or one that reads. */
const page = (name: string, view: Partial<StepView> = {}, change?: Partial<Host>) => {
  const stepId = name === "stopped" ? "review" : "read";
  const of = work(name);
  const run = (one: RunView): RunView => ({
    ...one,
    workflow: { ...one.workflow, steps: withEffort(one.workflow.steps) },
    steps: one.steps.map((step) => (step.stepId === stepId ? { ...step, ...view } : step)),
  });
  const workflow = of.workflow && { ...of.workflow, steps: withEffort(of.workflow.steps) };
  const place = { ...plainDrawing, stepId };
  const all = { ...of, workflow, runs: of.runs.map(run) };
  return show(
    <WorkScreen
      work={all}
      place={place}
      onPlace={() => undefined}
      problem={null}
      plainChat={null}
    />,
    change,
  );
};

describe("who does a step", () => {
  it("is before the start what the agent would get", () => {
    expect(page("stopped")).toContain("Claude Code, Opus 5.6. ");
    expect(page("stopped")).not.toContain("effort Max");
    const fast = { model: "claude-opus-5-5", effort: "max", fast: true };
    expect(page("stopped", {}, { worksWith: () => fast })).toContain(
      "Claude Code, Opus 5.5, effort Max, fast. ",
    );
  });

  it("stands on the cards of a draft without a second Claude under the first", () => {
    const place = { ...plainDrawing, stepId: null };
    const draft = { work: work("edit"), place, onPlace: () => undefined, problem: null };
    // The list of the real agent has the whole name, "Claude" with it.
    const models = [{ model: "claude-opus-5-6", name: "Claude Opus 5.6" }];
    const html = show(<WorkScreen {...draft} plainChat={null} />, {
      agents: [{ agent: "claude", models }],
    });
    expect(html).toContain(">Opus 5.6, Medium<");
    expect(html).not.toContain("Claude Opus 5.6, Medium");
  });

  it("is after the start what the agent got, and only the agent when nobody kept that", () => {
    const got = { model: "claude-opus-5-5", effort: "low" };
    expect(page("done", { worksWith: got })).toContain("Claude Code, Opus 5.5, effort Low");
    expect(page("done")).not.toMatch(/effort (?:Max|Low)/);
  });

  it("says Ultracode, because it starts many agents", () => {
    const got = { model: "claude-opus-5-5", effort: "low", ultracode: true };
    expect(page("done", { worksWith: got })).toContain(
      "Claude Code, Opus 5.5, effort Low, Ultracode",
    );
  });

  it("is the same in the receipt", () => {
    const run = work("done").runs[0];
    if (!run) throw new Error("There is no finished run.");
    const [step] = run.workflow.steps.filter(({ id }) => id === "read");
    const name = step?.name ?? "";
    const workflow = { ...run.workflow, steps: withEffort(run.workflow.steps) };
    expect(doneBy({ ...run, workflow }, name)).toBe("Claude Code");
    const steps = run.steps.map((one) =>
      one.stepId === "read" ? { ...one, worksWith: { model: "claude-opus-5-6", fast: true } } : one,
    );
    expect(doneBy({ ...run, workflow, steps }, name)).toBe("Claude Code, Opus 5.6, fast");
  });
});

describe("the choice of an effort", () => {
  it("says of a chosen one that the agent does not get it", () => {
    const choice = (effort: string) =>
      show(
        <EffortSelect
          {...{ agent: "claude", model: null, effort, className: "" }}
          onChange={() => undefined}
        />,
      );
    expect(choice("max")).toContain(">Max (not used)<");
    expect(choice("high")).not.toContain("not used");
  });
});

describe("two models with the same name", () => {
  const models = ["claude-opus-4-6", "claude-opus-4-6[1m]", "claude-opus-5-6"].map((model) => ({
    model,
    name: model,
  }));
  const agents: Host["agents"] = [{ agent: "claude", models }];

  it("show their ids, and each is a choice of its own", () => {
    const before = { agent: "claude", model: "claude-opus-5-6" } as const;
    const html = show(
      <WhoField
        before={before}
        value={{ agent: "claude", model: "claude-opus-4-6[1m]" }}
        onChange={() => undefined}
      />,
      { agents },
    );
    const chosen = /<option[^>]*selected=""[^>]*>([^<]*)</.exec(html)?.[1];
    expect(chosen).toBe("Claude Code, Opus 4.6 (claude-opus-4-6[1m])");
    expect(html).toContain(">Claude Code, Opus 4.6 (claude-opus-4-6)<");
    expect(html).toContain(">Claude Code, Opus 5.6<");
  });
});
