// "Copy the command" at the check that runs after a step.
import type { Workflow } from "@combraton/drawing";
import { expect, it } from "vite-plus/test";

import { liveExample, sheet } from "./liveExample";

/** The step before the check "Tests", which has not begun and shows what it will do. */
async function withCommand(command: string) {
  const live = liveExample("stopped");
  const having = (workflow: Workflow): Workflow => ({
    ...workflow,
    steps: workflow.steps.map((step) =>
      step.id === "tests" && step.kind === "check" ? { ...step, command } : step,
    ),
  });
  live.change((run) => ({ ...run, workflow: having(run.workflow) }));
  live.changeWork((work) => ({ ...work, workflow: work.workflow && having(work.workflow) }));
  const screen = await live.show({ stepId: "review" });
  return { live, screen };
}

const copy = sheet.getByRole("button", { name: "Copy the command" });

it("copies the whole command as it stands there, and says so", async () => {
  const command = "npm test -- orders \\\n  && docker compose down";
  const { live, screen } = await withCommand(command);
  await using _ = screen;
  await expect.element(sheet.getByText("The check after it runs")).toBeVisible();
  await copy.click();
  await expect.element(sheet.getByText("Copied.")).toBeVisible();
  expect(live.sent).toEqual([{ call: "copyText", input: command }]);
});

it("never puts a key into the clipboard", async () => {
  // Put together here, so that no file of ours holds anything that looks like a real key.
  const key = ["Zq7", "Vn2Kd"].join("");
  const { live, screen } = await withCommand(`curl "http://localhost:3000/a?token=${key}&page=2"`);
  await using _ = screen;
  await copy.click();
  await expect
    .poll(() => live.sent)
    .toEqual([{ call: "copyText", input: 'curl "http://localhost:3000/a?token=[hidden]&page=2"' }]);
});
