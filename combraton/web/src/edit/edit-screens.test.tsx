import { type AgentId, rules, type Workflow } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import type { ComponentProps, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { fakeHost } from "../../examples/fake-host.tsx";
import { callsOf } from "../../examples/fake-server.ts";
import { works } from "../../examples/works.ts";
import { CallsContext } from "../calls.ts";
import { Drawing } from "../drawing/drawing.tsx";
import { useShownPaths } from "../drawing/use-shown-paths.ts";
import { HostContext } from "../host.ts";
import { PlanTab } from "../plan/plan-tab.tsx";
import { FirstDrawingNow } from "../start/drawing-now.tsx";
import { plainDrawing } from "../work/reading.ts";
import { EditBar } from "./edit-bar.tsx";
import { StepEditor } from "./step-editor.tsx";

const none = () => undefined;

function html(name: string, screen: (work: WorkView) => ReactNode): string {
  const work = works.get(name);
  if (!work) throw new Error(`There is no example “${name}”.`);
  return renderToStaticMarkup(
    <HostContext value={fakeHost(none)}>
      <CallsContext value={callsOf(name)}>{screen(work)}</CallsContext>
    </HostContext>,
  );
}

const bar = (name: string) => html(name, (work) => <EditBar work={work} />);
const firstBar = (name: string) => html(name, (work) => <FirstDrawingNow work={work} />);
const plan = (name: string) =>
  html(name, (work) => <PlanTab work={work} run={null} onPlace={none} />);
const panel = (name: string, stepId: string) =>
  html(name, (work) => <StepEditor work={work} stepId={stepId} onPlace={none} onClose={none} />);
// The drawing without the page around it.
const DrawingAlone = (
  props: Omit<ComponentProps<typeof Drawing>, "paths" | "level" | "onGoal">,
) => (
  <Drawing
    {...props}
    level={null}
    onGoal={none}
    paths={useShownPaths({ ...props, isMeasured: true })}
  />
);
const drawing = (name: string) =>
  html(name, (work) => (
    <DrawingAlone
      work={work}
      place={plainDrawing}
      onPlace={none}
      plainChat={null}
      above={null}
      starting={false}
      problem={null}
      onRun={none}
    />
  ));
const count = (text: string, part: string) => text.split(part).length - 1;

describe("the Plan of a drawing that has not run", () => {
  it("lists what must be fixed, with Fix it only where there is a safe way", () => {
    const page = plan("edit-broken");
    expect(page).toMatch(/3 of \d+ rules are broken/);
    expect(count(page, ">Fix it<")).toBe(2);
    expect(count(page, ">Go to the step<")).toBe(3);
  });

  it("shows what only the server can find, in the list and in the step", () => {
    const told = "Worth a look: “Review the change” has the model";
    expect(plan("edit-model")).toContain(told);
    expect(plan("edit-model")).not.toContain("broken");
    expect(panel("edit-model", "review")).toContain("has the model");
    expect(panel("edit-model", "review")).toContain(">Fix it<");
    expect(panel("edit-model", "build")).not.toContain("has the model");
  });

  it("asks for the answers", () => {
    const page = plan("edit-blanks");
    expect(page).toContain("2 answers are missing");
    expect(count(page, "This still needs your answer.")).toBe(2);
    expect(count(page, ">Open the step<")).toBe(2);
    // Nothing is wrong with the drawing itself.
    expect(page).not.toContain("broken");
  });

  it("names every command, and marks none that is still cut as one that can be read", () => {
    const page = plan("edit-commands");
    expect(page).toContain("2 commands that run on your computer");
    expect(page).toContain("npm run lint\ncp -R reports ../somewhere-else");
    expect(page).toContain(">npm test<");
    expect(page).not.toContain("data-command=");
  });
});

describe("over a drawing that has not run", () => {
  it("says nothing while there is nothing to decide", () => {
    expect(bar("edit")).not.toContain("<p");
    expect(bar("edit-broken")).not.toContain("<p");
  });

  it("says who draws and for how long, with its chat and Stop", () => {
    const page = firstBar("drawing-long");
    expect(page).toContain("Claude Code is drawing.");
    expect(page).toContain("for 3 minutes");
    expect(page).toContain(">Open its chat<");
    expect(page).toContain("Stop drawing</button>");
    expect(firstBar("drawing-new")).not.toContain("Open its chat");
    expect(bar("drawing-change")).toContain("Stop</button>");
  });

  it("says what the checker does, and keeps the old drawing while it is changed", () => {
    const later = `then the checker goes through ${rules.length} rules`;
    expect(firstBar("drawing")).toContain(later);
    expect(firstBar("drawing-checked")).toContain(`Checking ${rules.length} rules.`);
    expect(firstBar("drawing-checked")).toContain("The checker reads what Claude Code drew.");
    expect(bar("drawing-change")).toContain("The drawing below stays");
  });

  it("says why the drawing went back, and that the agent draws again", () => {
    const page = firstBar("drawing-again");
    expect(page).toContain("Claude Code draws again.");
    expect(page).toContain("The checker sent it back a second time: “Review the change”");
    expect(page).toContain("from 1 to 5. And 1 more problem.");
    // What an agent wrote into a name cannot hide anything.
    const back = firstBar("drawing-back");
    expect(back).toContain("The checker sent it back: The drawing has no summary.");
    expect(back).not.toContain("more problem");
  });

  it("lets a failed drawing be tried again", () => {
    expect(bar("could-not-draw")).toContain("Let it draw again");
    expect(bar("could-not-draw")).not.toContain("What should be different?");
  });
});

describe("Run over a drawing", () => {
  it("is off while an answer is missing, and the cards say which needs a fix", () => {
    const page = drawing("edit-blanks");
    expect(page).toContain("Run is off.");
    expect(page).toContain("This still needs your answer");
    expect(page).toContain("Needs a fix");
    expect(page).not.toContain("Nothing runs until you press Run.");
  });

  it("is on when nothing is missing and nothing waits to be saved", () => {
    expect(drawing("edit")).toContain("Nothing runs until you press Run.");
  });

  it("stays on when an agent is not ready, and says where the run will wait", () => {
    const withAgents = (agents: readonly AgentId[]) =>
      html("edit", (work) => {
        const steps = work.workflow?.steps.map((step) =>
          step.id === "build" ? { ...step, agent: "gemini" as const } : step,
        );
        const host = { ...fakeHost(none), agents: agents.map((agent) => ({ agent, models: [] })) };
        return (
          <HostContext value={host}>
            <DrawingAlone
              work={{ ...work, workflow: { ...work.workflow!, steps: steps ?? [] } as Workflow }}
              place={plainDrawing}
              onPlace={none}
              plainChat={null}
              above={null}
              starting={false}
              problem={null}
              onRun={none}
            />
          </HostContext>
        );
      });
    const page = withAgents(["claude", "codex"]);
    expect(page).toContain("Gemini is not ready. The run will wait at “Build the retry queue”.");
    expect(page).toContain("Nothing runs until you press Run.");
    expect(withAgents(["claude", "codex", "gemini"])).not.toContain("not ready");
    // The app has not told the page about any agent yet.
    expect(withAgents([])).not.toContain("The run will wait");
  });

  it("says what it waits for while an agent draws another one", () => {
    expect(drawing("drawing-change")).toContain("Run is off while Claude Code draws.");
  });

  it("asks only once to leave the page while an agent draws the first one", () => {
    expect(count(drawing("drawing-new"), "You can leave this page")).toBe(1);
    expect(bar("drawing-new")).toBe("");
    expect(bar("drawing-change")).not.toContain("You can leave this page");
  });
});

describe("the panel of a step", () => {
  it("says of an agent that cannot work now only that it is not ready", () => {
    const work = works.get("edit-broken");
    const steps = work?.workflow?.steps.map((step) =>
      "agent" in step ? { ...step, agent: "minimax" as const } : step,
    );
    const step = steps?.find((one) => "agent" in one);
    if (!work?.workflow || !steps || !step) throw new Error("There is no agent's step.");
    const page = html("edit-broken", () => (
      <StepEditor
        work={{ ...work, workflow: { ...work.workflow!, steps } }}
        stepId={step.id}
        onPlace={none}
        onClose={none}
      />
    ));
    expect(page).toContain("MiniMax (not ready)");
  });

  it("has who does it first, then what it is told, and says the rest in closed lines", () => {
    const page = panel("edit", "build");
    const labels = ["Agent", "Model", "Effort", "What it is told", "Hands on", "Files"];
    const places = labels.map((label) => page.indexOf(`>${label}<`));
    expect(places).not.toContain(-1);
    expect(places).toEqual(places.toSorted((one, other) => one - other));
    expect(page).not.toContain(">Name<");
    expect(page).not.toMatch(/<details[^>]* open/);
  });

  it("has the answers of a question, and the command and loop of a check", () => {
    expect(panel("edit", "window")).toContain('aria-label="Answer 1"');
    expect(panel("edit", "tests")).toContain("Command that must pass");
    expect(panel("edit", "tests")).toContain("If the command fails, send the work back to");
  });

  it("says of an answer that ends what the card says, also where no answer goes on", () => {
    expect(panel("edit", "window")).toContain(">Work ends<");
    const page = html("edit", (work) => {
      const steps = work.workflow!.steps.map((step) =>
        step.kind === "question"
          ? { ...step, answers: step.answers.map(({ say }) => ({ say, then: "end" as const })) }
          : step,
      );
      const last = { ...work, workId: "last-question", workflow: { ...work.workflow!, steps } };
      return <StepEditor work={last} stepId="window" onPlace={none} onClose={none} />;
    });
    expect(page).toContain(">Work goes to its end<");
    expect(page).not.toContain(">Work ends<");
  });

  it("says so when the step is gone", () => {
    expect(panel("edit", "nothing")).toContain("This step is not in the drawing any more.");
  });
});
