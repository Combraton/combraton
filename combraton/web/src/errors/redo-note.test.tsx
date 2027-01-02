import { redoSentence } from "@combraton/drawing";
import type { Trouble } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { works } from "../../examples/works.ts";
import { RedoNote } from "./redo-note.tsx";

const redo = (stepId: string, why: Trouble) =>
  redoSentence(works.get("failed")?.workflow?.steps ?? [], { stepId, why });

describe("what another try does to the files, said before the click", () => {
  it("warns that they go back, for a step that changes files", () => {
    expect(redo("build", "agentFailed")).toBe(
      "The files go back to how they were before this step. What you changed in the run's folder since then goes too.",
    );
  });

  it("says that a check, a review and a step that only reads run on the files as they are", () => {
    for (const stepId of ["tests", "review", "read"]) {
      const sentence = redo(stepId, "checkFailed");
      expect(sentence).toContain("on the files as they are");
      expect(sentence).not.toContain("go back");
    }
  });

  it("does not send the note to the agent before a review that did not end", () => {
    expect(redo("review", "noResult")).toBe("The review runs again with your note.");
  });

  it("stands where the note is written, and belongs to it for a screen reader", () => {
    const page = renderToStaticMarkup(
      <RedoNote
        effect={redo("build", "agentFailed")}
        off={false}
        note=""
        onNote={() => undefined}
        onRedo={() => undefined}
        onCancel={() => undefined}
      />,
    );
    const id = /aria-describedby="([^"]+)"/.exec(page)?.[1];
    expect(page).toContain(`<p id="${id}"`);
    expect(page.indexOf("The files go back")).toBeLessThan(page.indexOf("Redo the step"));
  });
});
