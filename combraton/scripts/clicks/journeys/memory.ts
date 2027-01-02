// oxlint-disable effecttsgo/node-builtin-import -- Click tests, with no Effect runtime.
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import { expect } from "playwright/test";

import type { Move } from "../agents/play.ts";
import { journey } from "../journey.ts";
import {
  card,
  letAgentDraw,
  newChat,
  panel,
  press,
  pressRun,
  runFirst,
  see,
} from "../on-screen.ts";
import { buildOwl, draw } from "../plays.ts";
import { WITH_OWL } from "../project.ts";

const NOTE = "The website reads the list of birds too.";

const buildAndNote: readonly Move[] = [
  { do: "write", file: "birds.mjs", text: WITH_OWL },
  {
    do: "handIn",
    result: "Added the owl to the list",
    notes: [{ kind: "finding", by: "agent", text: NOTE, files: ["birds.mjs"] }],
  },
];

journey(
  "a note is kept, given to the next work, and gets old with its file",
  { drawing: [draw("claude")], "Add the bird": [buildAndNote, buildOwl] },
  async ({ page, folder }) => {
    await letAgentDraw(page);
    await runFirst(page);
    await press(page, "See the receipt");
    const written = page.getByRole("list", { name: "Notes from the agents" });
    await see(written, `Found out: ${NOTE}`);
    await see(written, "Claude Code wrote this. Not confirmed.");
    await press(written, "Keep");
    await see(written, "Claude Code wrote this. You kept it.");
    await press(page, "Merge into your folder");
    await press(page.getByRole("dialog"), "Merge into your folder");
    await expect(page.getByRole("dialog")).toBeHidden();

    await press(page, "Memory");
    const note = page.getByRole("listitem").filter({ hasText: NOTE });
    await see(note, "Written by Claude Code");
    await see(note, "About birds.mjs");
    await expect(note).not.toContainText("Not confirmed");
    await expect(note).not.toContainText("May be out of date");

    await newChat(page);
    await letAgentDraw(page);
    await pressRun(page);
    await see(page, "“Run the tests” passed.");
    await card(page, "Add the bird. Claude Code. Its check passed.").click();
    const step = panel(page, "Add the bird");
    await step.getByText("Given", { exact: true }).click();
    await expect(step.getByText("# The goal of the whole work")).toContainText(NOTE);
    // Nothing warns of it: the person has confirmed it, and its file is as it was.
    const given = step.getByRole("listitem").filter({ hasText: NOTE });
    await expect(given).toHaveCount(1);
    await expect(given).not.toContainText("Nobody has confirmed it");
    await expect(given).not.toContainText("May be out of date");

    await NodeFSP.writeFile(NodePath.join(folder, "birds.mjs"), "export const birds = [];\n");
    await press(page, "Memory");
    await see(note, "May be out of date. This file changed or went away since: birds.mjs");
    await see(note, "Given to an agent");
  },
);
