import { builtInTemplates, type CheckResult, fixProblem } from "@combraton/drawing";
import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { commandsPlain } from "../../examples/command-html.ts";
import { fakeHost } from "../../examples/fake-host.tsx";
import { callsOf } from "../../examples/fake-server.ts";
import { CallsContext } from "../calls.ts";
import { wrongModels } from "../edit/checks.ts";
import { HostContext } from "../host.ts";
import { readTemplate } from "./read-template.ts";
import { ReviewTemplate } from "./review-template.tsx";

const none = () => undefined;
const [template] = builtInTemplates;

const reviewOf = (found: CheckResult) =>
  commandsPlain(
    renderToStaticMarkup(
      <HostContext value={fakeHost(none)}>
        <CallsContext value={callsOf("templates")}>
          <ReviewTemplate projectId="pickup" found={found} onBack={none} onSaved={none} />
        </CallsContext>
      </HostContext>,
    ),
  );
const review = (text: string) => reviewOf(readTemplate(text));

describe("a template that comes from a file or an agent", () => {
  it("cannot be saved with a model of another agent, and one click takes that out", () => {
    const { workflow } = template!;
    const steps = workflow.steps.map((step) =>
      step.id === "review" && "agent" in step ? { ...step, model: "gpt-6-luna" } : step,
    );
    const text = '"Review it" has the model "gpt-6-luna", and Claude Code does not have that one.';
    const problem = { rule: 19, level: "mustFix", stepId: "review", text } as const;
    const found = { workflow: { ...workflow, steps }, problems: [problem], canRun: false };
    const page = reviewOf(found);
    expect(page).toContain("It cannot be saved like this:");
    expect(page).toContain("does not have that one");
    expect(page).toContain(">Fix it<");
    // It stays while only the name is changed, and is gone as soon as the step has another model.
    const mended = fixProblem(found.workflow, problem);
    expect(mended).toEqual(workflow);
    expect(wrongModels(found, { ...found.workflow, name: "Another" })).toEqual([problem]);
    expect(wrongModels(found, workflow)).toEqual([]);
  });

  it("is found between other words", () => {
    const answer = `Here it is:\n\`\`\`json\n${JSON.stringify(template?.workflow)}\n\`\`\`\nDone.`;
    expect(readTemplate(answer).workflow?.name).toBe(template?.workflow.name);
  });

  it("says why when there is no drawing in the text", () => {
    const found = readTemplate("Sorry, I cannot help with that.");
    expect(found.workflow).toBeNull();
    expect(found.problems[0]?.text).toBe("There is no drawing in this text.");
  });

  it("shows every command whole before it can be saved", () => {
    const workflow = {
      ...template?.workflow,
      blanks: [],
      steps: [
        {
          id: "wipe",
          kind: "check",
          name: "Look around",
          command: `echo start && ${"a-very-long-word".repeat(20)} && rm -rf build`,
          after: [],
        },
      ],
      loops: [],
    };
    const page = review(JSON.stringify(workflow));
    expect(page).toContain(`${"a-very-long-word".repeat(20)} &amp;&amp; rm -rf build</code>`);
    expect(page).toContain("Save template");
  });

  it("cannot be saved while something must be fixed", () => {
    const page = review(JSON.stringify({ ...template?.workflow, steps: [] }));
    expect(page).toContain("It cannot be saved like this");
    expect(page).toMatch(/disabled=""[^>]*>Save template/);
  });
});
