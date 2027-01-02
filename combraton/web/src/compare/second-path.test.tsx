import type { RunView, StepView, WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { works } from "../../examples/works.ts";
import { fakeHost } from "../../examples/fake-host.tsx";
import { callsOf } from "../../examples/fake-server.ts";
import { CallsContext } from "../calls.ts";
import { HostContext, ProjectContext } from "../host.ts";
import { StepPanel } from "../step/step-panel.tsx";
import { NoteForm } from "./redo-form.tsx";
import { SecondPath } from "./second-path.tsx";

const panel = (name: string, stepId: string) => {
  const work: WorkView | undefined = works.get(name);
  const run = work?.runs[0];
  if (!work || !run) throw new Error(`There is no example "${name}".`);
  return renderToStaticMarkup(
    <SecondPath work={work} run={run} stepId={stepId} onPlace={() => undefined} />,
  );
};

// The open form of "Redo this step", as it shows once the button is pressed.
const redoForm = (stepId: string, name = "done") => {
  const run = works.get(name)?.runs[0];
  const step = run?.workflow.steps.find((one) => one.id === stepId);
  if (!run || !step) throw new Error(stepId);
  return renderToStaticMarkup(
    <HostContext value={fakeHost(() => undefined)}>
      <CallsContext value={callsOf(name)}>
        <ProjectContext value="fernpost">
          <NoteForm
            run={run}
            step={step}
            kind="redo"
            onStarted={() => undefined}
            onCancel={() => undefined}
          />
        </ProjectContext>
      </CallsContext>
    </HostContext>,
  );
};

describe("starting a second path", () => {
  it("offers both ways on a finished step, and only redo on the last one", () => {
    expect(panel("done", "plan")).toContain("Branch from here");
    expect(panel("done", "plan")).toContain("Redo this step");
    expect(panel("done", "tests")).not.toContain("Branch from here");
    expect(panel("done", "tests")).toContain("Redo this step");
  });

  it("is off with one sentence once the folder of the run is removed", () => {
    const off = panel("folder-removed", "plan");
    expect(off.match(/ disabled=""/g)).toHaveLength(2);
    expect(off).toContain("You removed the folder of this run, so nothing can start from it.");
    // The chat of the step can be read, and nobody can write in it.
    const work = works.get("folder-removed");
    if (!work) throw new Error("There is no example without a folder.");
    const open = renderToStaticMarkup(
      <HostContext value={fakeHost(() => undefined)}>
        <CallsContext value={callsOf("folder-removed")}>
          <StepPanel
            work={work}
            run={work.runs[0] ?? null}
            stepId="build"
            onPlace={() => undefined}
            onClose={() => undefined}
          />
        </CallsContext>
      </HostContext>,
    );
    expect(open).toContain("I will add a queue");
    expect(open).not.toContain("The app shows its own chat here");
    expect(open).toContain(
      "You removed the folder that Codex worked in, so this chat cannot go on.",
    );
  });

  it("is off too when the folder went away by itself, as the server would refuse it", () => {
    const off = panel("folder-gone", "build");
    expect(off).toContain(' disabled=""');
    expect(off).toContain("The folder of this run is gone, so nothing can start from it.");
  });

  describe("from a step that would be told too much", () => {
    const why = "This step did not start, because what it would be told was too long.";
    const long = works.get("too-long")!;
    const run = long.runs[0]!;
    const page = (changed: Partial<RunView>) =>
      renderToStaticMarkup(
        <SecondPath
          work={long}
          run={{ ...run, ...changed }}
          stepId="build"
          onPlace={() => undefined}
        />,
      );
    const buildIs = (changed: Partial<StepView>) =>
      run.steps.map((step) => (step.stepId === "build" ? { ...step, ...changed } : step));

    it("is off, also once the run is ended", () => {
      for (const html of [page({}), page({ state: "ended", pause: null })]) {
        expect(html).toContain(' disabled=""');
        expect(html).toContain(why);
      }
    });

    it("is there when the step had been told less before and was sent back", () => {
      const html = page({ steps: buildIs({ chatId: "chat-build", round: 1 }) });
      expect(html).not.toContain(' disabled=""');
      expect(html).not.toContain(why);
    });

    it("is there when its agent had begun: a new path is not told what the person wrote in its chat", () => {
      const line = "“Build the retry queue” broke off and did not go on.";
      const startedAt = "2026-12-24T10:00:00.000Z";
      const html = page({ steps: buildIs({ chatId: "chat-build", round: 1, startedAt, line }) });
      expect(html).not.toContain(' disabled=""');
      expect(html).not.toContain(why);
    });

    it("is there after any other failure", () => {
      const steps = buildIs({ line: "Codex ended with an error." });
      expect(page({ steps })).not.toContain(' disabled=""');
    });
  });

  it("stands in the panel of a step that has ended", () => {
    const work = works.get("done");
    if (!work) throw new Error("There is no finished example.");
    const open = renderToStaticMarkup(
      <HostContext value={fakeHost(() => undefined)}>
        <CallsContext value={callsOf("done")}>
          <StepPanel
            work={work}
            run={work.runs[0] ?? null}
            stepId="plan"
            onPlace={() => undefined}
            onClose={() => undefined}
          />
        </CallsContext>
      </HostContext>,
    );
    expect(open).toContain("Branch from here");
    expect(open).toContain("Redo this step");
  });

  it("offers nothing for a step that has not ended", () => {
    expect(panel("running", "read")).toBe("");
    expect(panel("running", "build")).toBe("");
  });

  it("leads to the comparison when there is a second path already", () => {
    const html = panel("two-paths", "build");
    expect(html).toContain("This work has its new path already.");
    expect(html).not.toContain("Redo this step");
  });

  it("says the same true thing of redo for every kind of step", () => {
    for (const stepId of ["read", "build", "review", "tests", "window"]) {
      expect(redoForm(stepId)).toContain(
        "The new path starts from the files as they were before this step.",
      );
    }
  });

  it("offers another agent or model only where an agent does the step", () => {
    for (const stepId of ["read", "build", "review"]) {
      const html = redoForm(stepId);
      expect(html).toContain("Who does it this time?");
      expect(html).toContain("The same as before");
      expect(html).toContain("Claude Code, its usual model (Opus 5.6)");
    }
    expect(redoForm("tests")).not.toContain("Who does it this time?");
    expect(redoForm("window")).not.toContain("Who does it this time?");
  });

  it("offers no second path once the first is in the folder, and says why", () => {
    const why = "The first path is in your folder already, so another one could never go there.";
    const merged = panel("receipt-merged", "build");
    expect(merged).toContain(why);
    expect(merged.match(/<button[^>]*disabled=""/g)).toHaveLength(2);
    expect(panel("done", "build")).not.toContain(why);
    expect(panel("done", "build")).not.toContain('disabled=""');
    expect(redoForm("build")).toContain("There is room for one.");
  });
});
