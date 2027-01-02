import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { firstReceipt, firstRun, secondReceipt, secondRun } from "../../examples/compare-data.ts";
import { callsOf } from "../../examples/fake-server.ts";
import { CallsContext } from "../calls.ts";
import { textToCopy } from "./account.ts";
import { Sections } from "./sections.tsx";

const sections = (receipt = firstReceipt, run = firstRun) =>
  renderToStaticMarkup(
    <CallsContext value={callsOf("done")}>
      <Sections
        {...{ receipt, run }}
        decided={new Map()}
        onDecided={() => undefined}
        onPlace={() => undefined}
      />
    </CallsContext>,
  );

const noted = "No new table. Keep it on the parcel.";

// A first path whose first step was taken from the chat that the work started in.
const fromChat = {
  ...firstRun,
  steps: firstRun.steps.map((step) => (step.stepId === "read" ? { ...step, reused: true } : step)),
};

describe("what the receipt says of decisions and of what was taken over", () => {
  it("has the note of the new path under the decisions, after the answer it may overrule", () => {
    const html = sections(secondReceipt, secondRun());
    const decisions = html.slice(html.indexOf(">Decisions<"), html.indexOf(">Notes from"));
    expect(decisions.indexOf(noted)).toBeGreaterThan(decisions.indexOf("You chose"));
    const copy = textToCopy(secondReceipt, { run: secondRun(), paths: 2, decided: new Map() });
    expect(copy).toContain(`- Decided: Your note for the new path: “${noted}”`);
    expect(sections()).not.toContain("Your note for the new path");
  });

  it("says on a first path that the step came from your chat", () => {
    expect(sections(firstReceipt, fromChat)).toContain("From your chat.");
    expect(sections(firstReceipt, fromChat)).not.toContain("first path");
    const copy = textToCopy(firstReceipt, { run: fromChat, paths: 1, decided: new Map() });
    expect(copy).toContain("(Claude Code, from your chat)");
  });

  it("names the older run that a step was taken over from", () => {
    const begun = { ...fromChat, begunFrom: { runId: "older", number: 4, stepId: "plan" } };
    expect(sections(firstReceipt, begun)).toContain("Taken over from run 4.");
    expect(sections(firstReceipt, begun)).not.toContain("your chat");
    const copy = textToCopy(firstReceipt, { run: begun, paths: 1, decided: new Map() });
    expect(copy).toContain("(Claude Code, taken over from run 4)");
  });
});
