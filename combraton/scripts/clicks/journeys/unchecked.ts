// Work whose output lies outside of the project, and a review that could not look at all of it.
import { expect } from "playwright/test";

import { journey } from "../journey.ts";
import { card, letAgentDraw, panel, press, runFirst, see } from "../on-screen.ts";

const plan = "/data/ana/plan.md";
const missed = "I could not open the plan, because it is not in this folder.";

const drawing = {
  format: "combraton.workflow/1",
  name: "Plan the owl",
  summary: "Claude Code writes a plan. Codex reviews it.",
  useWhen: "You want a plan.",
  blanks: [],
  steps: [
    {
      id: "plan",
      kind: "agent",
      name: "Write the plan",
      agent: "claude",
      files: "changes",
      brief: `Write the plan to ${plan}.`,
      gives: "the plan as a table",
      after: [],
    },
    {
      id: "review",
      kind: "review",
      name: "Review the plan",
      agent: "codex",
      files: "reads",
      brief: `Read the plan in ${plan}.`,
      gives: "reviewed plan",
      after: ["plan"],
    },
  ],
  loops: [{ from: "review", backTo: "plan", max: 1 }],
};

journey(
  "an approval says what nobody checked",
  {
    drawing: [
      [
        { do: "handIn", result: "Plan the owl" },
        { do: "say", text: JSON.stringify(drawing) },
      ],
    ],
    "Write the plan": [
      [
        { do: "say", text: "| Day | Plan |\n| --- | --- |\n| Monday | Draw the owl |" },
        { do: "handIn", result: `Wrote ${plan}`, made: [{ path: plan, what: "the plan" }] },
      ],
    ],
    "Review the plan": [
      [
        {
          do: "handIn",
          result: "The table looks right",
          verdict: "approved",
          notChecked: [missed],
        },
      ],
    ],
  },
  async ({ page }) => {
    const approved = "Approved, but not everything was checked: The table looks right";
    await letAgentDraw(page);
    await runFirst(page);
    await see(page, "Finished. No file was changed in this project's folder.");
    await see(page, "Not everything was checked. No command proved it.");
    await see(page, "Wrote plan.md");

    await card(page, "Review the plan. Codex.").click();
    await see(panel(page, "Review the plan"), approved);

    await press(page, "See the receipt");
    const done = page.getByRole("region", { name: "Done", exact: true });
    await see(done, approved);
    const result = page.getByRole("region", { name: "Result", exact: true });
    await see(
      result,
      /^No file was changed in this project's folder, so there is nothing to merge\./,
    );
    const notProved = page.getByRole("region", { name: "Not proved", exact: true });
    await see(notProved, `“${missed}”`);
    await see(notProved, "Codex wrote this in “Review the plan”.");
    // The result names the file outside of the project. What the steps did leaves its folder out.
    await expect(done).not.toContainText(plan);
  },
);
