// The largest workflow: an agent draws twenty steps, the person reads its commands, and it runs to its end.
import { expect, type Page, test } from "playwright/test";

import type { Move } from "../agents/play.ts";
import { journey } from "../journey.ts";
import { card, letAgentDraw, press, runFirst, see } from "../on-screen.ts";
import { approve, buildOwl, buildWrongBird, drawThis } from "../plays.ts";
import { PROOF } from "../project.ts";

const parts = ["one", "two", "three", "four", "five", "six", "seven"];
const fileOf = (part: string) => `part-${part}.txt`;

const agent = (id: string, name: string, more: object) => ({
  id,
  kind: "agent",
  name,
  agent: "claude",
  files: "changes",
  brief: `${name}, and nothing else.`,
  gives: "what was done",
  ...more,
});

const read = { files: "reads", after: [] };
const steps = [
  agent("list", "Read the list", read),
  agent("test", "Read the test", { ...read, agent: "codex" }),
  agent("plan", "Plan the parts", { files: "reads", after: ["list", "test"] }),
  ...parts.flatMap((part, at) => [
    agent(part, `Write part ${part}`, {
      agent: at % 2 === 0 ? "codex" : "claude",
      after: [at === 0 ? "plan" : `check_${parts[at - 1]}`],
    }),
    {
      id: `check_${part}`,
      kind: "check",
      name: `Check part ${part}`,
      command: `test -s ${fileOf(part)}`,
      after: [part],
    },
  ]),
  agent("review", "Review the parts", {
    kind: "review",
    agent: "codex",
    files: "reads",
    after: ["check_seven"],
  }),
  agent("build", "Add the bird", { after: ["review"] }),
  { id: "tests", kind: "check", name: "Run the tests", command: PROOF, after: ["build"] },
];

const drawing = {
  format: "combraton.workflow/1",
  name: "Add the owl in parts",
  summary:
    "Two agents read. Seven parts are written one after the other, and a command checks each.",
  useWhen: "You want one more bird in the list, in many small steps.",
  blanks: [],
  steps,
  loops: [{ from: "tests", backTo: "build", max: 1 }],
};

const reads: readonly Move[] = [
  { do: "say", text: "I read it." },
  { do: "handIn", result: "Read it" },
];
const writes = (part: string): readonly Move[] => [
  { do: "write", file: fileOf(part), text: `Part ${part}\n` },
  { do: "handIn", result: `Wrote part ${part}` },
];

/** Reads the commands that no card shows whole. A press on Run leads to the next one, and starts nothing. */
async function readCommands(page: Page): Promise<void> {
  const run = page.getByRole("button", { name: "Run", exact: true });
  await test.step("read the commands", async () => {
    await expect(async () => {
      if ((await run.getAttribute("data-starts")) !== "true") await run.click();
      await expect(run).toHaveAttribute("data-starts", "true", { timeout: 3000 });
    }).toPass();
  });
}

/** Reads the log from its end to its beginning. It draws only what is in sight, and every step has a line. */
async function readLog(page: Page): Promise<void> {
  await test.step("read the log", async () => {
    const log = page.getByRole("region", { name: "Log" });
    await see(log, "Proved: Run the tests.");
    // It opens at its end, also below a high box.
    await expect(log.getByRole("button", { name: "See the receipt" })).toBeInViewport();
    await expect(page.getByRole("button", { name: "Scroll to end" })).toHaveCount(0);
    await see(log, "Round 2, sent back because this failed");
    // The list hides its lines until it has found its place.
    const above = log.getByText(/^Round 2, sent back/);
    const canBeSeen = (line: Element) => line.checkVisibility({ opacityProperty: true });
    await expect.poll(() => above.evaluate(canBeSeen)).toBe(true);
    const seen = new Set<string>();
    await log.hover();
    await expect(async () => {
      const lines = (await log.innerText()).split("\n");
      for (const { name } of steps) if (lines.includes(name)) seen.add(name);
      await page.mouse.wheel(0, -400);
      expect(steps.filter(({ name }) => !seen.has(name))).toEqual([]);
    }).toPass();
    await expect(log.getByText("I read it.").first()).toBeVisible();
    await expect(log.getByText("Handed in: Seven parts")).toBeVisible();
    await expect(log.getByText(/^Handed in/)).toHaveCount(1);
  });
}

journey(
  "a workflow of twenty steps runs to its end",
  {
    drawing: [drawThis(drawing)],
    "Read the list": [reads],
    "Read the test": [reads],
    // It says and does nothing else, so the log tells what it handed in.
    "Plan the parts": [[{ do: "handIn", result: "Seven parts" }]],
    ...Object.fromEntries(parts.map((part) => [`Write part ${part}`, [writes(part)]])),
    "Review the parts": [approve],
    "Add the bird": [buildWrongBird, buildOwl],
  },
  async ({ page, asked }) => {
    expect(steps).toHaveLength(20);
    await letAgentDraw(page);
    await readCommands(page);
    await runFirst(page);
    await see(page, "Finished. Not in your folder yet.");
    await expect(card(page, "Add the bird. Claude Code. Its check passed.")).toBeAttached();
    expect(asked()).toHaveLength(1 + 3 + parts.length + 2);
    await press(page, "All steps");
    await readLog(page);
    await press(page, "Times");
    const all = page.getByRole("region", { name: "All steps" });
    await expect(all.getByRole("listitem")).toHaveCount(20);
  },
);
