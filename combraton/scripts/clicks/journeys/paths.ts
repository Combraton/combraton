// oxlint-disable effecttsgo/node-builtin-import -- Click tests, with no Effect runtime.
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import { expect } from "playwright/test";

import type { Move } from "../agents/play.ts";
import { journey } from "../journey.ts";
import { card, drawFromTemplate, letAgentDraw, panel, press, runFirst, see } from "../on-screen.ts";
import { approve, buildOwl, draw } from "../plays.ts";
import { git } from "../project.ts";

const NOTE = "Put the birds in the order of the alphabet.";
const STARTED = "New path started. The first path is kept.";
const SORTED = `export const birds = ["owl", "robin", "wren"];\n`;

const buildSorted: readonly Move[] = [
  { do: "write", file: "birds.mjs", text: SORTED },
  { do: "write", file: "owl.md", text: "The owl hunts at night.\n" },
  { do: "handIn", result: "Sorted the birds" },
];

/** What git says is different in the person's folder. */
const changesIn = (folder: string): string => git(folder, "status", "--porcelain");

journey(
  "a step is done again, and the person takes the new path",
  { drawing: [draw("claude")], "Add the bird": [buildOwl, buildSorted] },
  async ({ page, folder }) => {
    await letAgentDraw(page);
    await runFirst(page);
    await see(page, '"Run the tests" passed.');
    await card(page, "Add the bird. Claude Code. Its check passed.").click();
    await press(panel(page, "Add the bird"), "Redo this step");
    const form = page.getByRole("form", { name: "Redo this step" });
    await form.getByLabel("What should be different this time?").fill(NOTE);
    await press(form, "Redo this step");
    await see(page, STARTED);
    await press(page, "Compare");

    const table = page.getByRole("table", { name: "The two paths, compared" });
    await expect(table.getByText('Finished. "Run the tests" passed.')).toHaveCount(2);
    await see(table, `You did "Add the bird" again. Your note: "${NOTE}"`);
    await expect(page.getByRole("button", { name: "Changed birds.mjs" })).toBeVisible();
    await expect(page.getByRole("button", { name: "New owl.md" })).toBeVisible();
    expect(changesIn(folder)).toBe("");

    await press(page, "Take the new path");
    await see(page.getByRole("dialog"), "2 files will change in your folder.");
    await press(page.getByRole("dialog"), "Merge into your folder");
    await see(page, "The new path was merged into your folder.");
    await see(table, "You took this path.");
    expect(changesIn(folder)).toBe(" M birds.mjs\n?? owl.md\n");
    expect(await NodeFSP.readFile(NodePath.join(folder, "birds.mjs"), "utf8")).toBe(SORTED);

    await press(page, "Back to the drawing");
    await press(page, "Receipt");
    await see(page, "The new path was merged into your folder.");
  },
);

journey(
  "the person changed the same file, so nothing is taken",
  { "Build it": [buildOwl], "Review the change": [approve] },
  async ({ page, folder }) => {
    await drawFromTemplate(page);
    await runFirst(page);
    await press(page, "Keep it");
    await see(page, '"Prove that it works" passed.');
    await card(page, "Build it. Claude Code. Its check passed.").click();
    await press(panel(page, "Build it"), "Branch from here");
    const form = page.getByRole("form", { name: "Branch from here" });
    await form.getByLabel("What should be different this time?").fill("Look twice.");
    await press(form, "Branch from here");
    await see(page, STARTED);
    await press(page, "Compare");
    await press(page, "Answer what waits");
    await press(panel(page, "Needs you"), "Keep it");
    await press(page, "Compare");
    const table = page.getByRole("table", { name: "The two paths, compared" });
    await expect(table.getByText('Finished. "Prove that it works" passed.')).toHaveCount(2);

    const file = NodePath.join(folder, "birds.mjs");
    const own = `export const birds = ["robin", "wren", "my own bird"];\n`;
    await NodeFSP.writeFile(file, own);
    await press(page, "Take the new path");
    await press(page.getByRole("dialog"), "Merge into your folder");
    const clash = page.getByRole("dialog");
    await see(clash, "Nothing was merged, and nothing in your folder was touched.");
    await see(clash, "This file changed in your folder since this work started");
    await see(clash, "birds.mjs");
    expect(await NodeFSP.readFile(file, "utf8")).toBe(own);
    expect(changesIn(folder)).toBe(" M birds.mjs\n");
    await press(clash, "Close");
    await expect(table.getByText("You took this path.")).toBeHidden();
  },
);

journey(
  "the person changes what a step is given, and the new path runs it with that",
  { drawing: [draw("claude")], "Add the bird": [buildOwl, buildSorted] },
  async ({ page }) => {
    await letAgentDraw(page);
    await runFirst(page);
    await see(page, '"Run the tests" passed.');
    await card(page, "Add the bird. Claude Code. Its check passed.").click();
    const step = panel(page, "Add the bird");
    await step.getByText("Given", { exact: true }).click();
    await step.getByRole("button", { name: "Edit: Written for this step" }).click();
    await step.getByRole("textbox").fill(NOTE);
    await step.getByRole("button", { name: "Remove: Your goal" }).click();
    await see(step, "Left out the next time this step runs.");
    await press(step, "Branch from here with these changes");
    const dialog = page.getByRole("dialog", { name: "Branch from here" });
    await see(dialog, "Its text: you changed it");
    await see(dialog, "The goal: left out");
    await press(dialog, "Start the new path");
    await see(page, STARTED);

    await card(page, "New path. Add the bird. Claude Code. Its check passed.").click();
    await step.getByText("Given", { exact: true }).click();
    await see(step, "You changed this for this path.");
    await see(step, "You left this out.");
    await expect(step.getByText(`# Your step: Add the bird ${NOTE}`)).toHaveCount(1);
    await expect(step.getByText("# The goal of the whole work")).toHaveCount(0);
  },
);
