import type { WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { fakeHost } from "../../examples/fake-host.tsx";
import { callsOf } from "../../examples/fake-server.ts";
import { works } from "../../examples/works.ts";
import { CallsContext } from "../calls.ts";
import { HostContext } from "../host.ts";
import { plainDrawing } from "../work/reading.ts";
import { EditBar } from "./edit-bar.tsx";
import { StepEditor } from "./step-editor.tsx";

const none = () => undefined;

function html(name: string, screen: (work: WorkView) => ReactNode): string {
  const work = works.get(name);
  if (!work) throw new Error(`There is no example "${name}".`);
  return renderToStaticMarkup(
    <HostContext value={fakeHost(none)}>
      <CallsContext value={callsOf(name)}>{screen(work)}</CallsContext>
    </HostContext>,
  );
}

const bar = (name: string) =>
  html(name, (work) => <EditBar work={work} place={plainDrawing} onPlace={none} />);
const panel = (name: string, stepId: string) =>
  html(name, (work) => <StepEditor work={work} stepId={stepId} onPlace={none} onClose={none} />);
const count = (text: string, part: string) => text.split(part).length - 1;

describe("over a drawing that has not run", () => {
  it("lists what must be fixed, with Fix it only where there is a safe way", () => {
    const page = bar("edit-broken");
    expect(page).toContain("3 things");
    expect(count(page, ">Fix it<")).toBe(2);
    expect(count(page, ">Open the step<")).toBe(3);
  });

  it("asks for the answers, and shows every command whole", () => {
    const page = bar("edit-blanks");
    expect(page).toContain("This still needs your answer: What should be built?");
    expect(page).toContain("[Which command proves that it works?]</code>");
  });

  it("says who draws and for how long, with its chat and Stop", () => {
    expect(bar("drawing-long")).toContain("Claude is drawing.");
    expect(bar("drawing-long")).toContain("for 3 minutes");
    expect(bar("drawing-long")).toContain(">Open its chat<");
    expect(bar("drawing-long")).toContain("Stop</button>");
    expect(bar("drawing-new")).not.toContain("Open its chat");
  });

  it("says that the drawing went back, and keeps the old one while it is changed", () => {
    expect(bar("drawing-again")).toContain("Claude corrects its drawing.");
    expect(bar("drawing-again")).toContain("went back twice");
    expect(bar("drawing-change")).toContain("The drawing below stays");
  });

  it("lets a failed drawing be tried again", () => {
    expect(bar("could-not-draw")).toContain("Let it draw again");
    expect(bar("could-not-draw")).not.toContain("What should be different?");
  });
});

describe("the panel of a step", () => {
  it("has a named field for everything an agent's step says", () => {
    const page = panel("edit", "build");
    for (const label of ["Name", "Agent", "Model", "What it is asked to do", "Files"]) {
      expect(page).toContain(`>${label}<`);
    }
    expect(page).toContain("Add a step after this one");
    expect(page).toContain("Remove this step");
  });

  it("has the answers of a question, and the command and loop of a check", () => {
    expect(panel("edit", "window")).toContain('aria-label="Answer 1"');
    expect(panel("edit", "tests")).toContain("Command that proves it");
    expect(panel("edit", "tests")).toContain("If the command fails, send the work back to");
  });

  it("says so when the step is gone", () => {
    expect(panel("edit", "nothing")).toContain("This step is not in the drawing any more.");
  });
});
