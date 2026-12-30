// What stands beside a drawing by itself goes when the page gets narrow, or when the person hides it in
// another window. With words in it that were not sent it stays, whatever form they are in.
import type { WorkPlace } from "@combraton/web";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { aMoment, liveExample, openPlan, rememberPanel } from "./liveExample";

const button = (name: string | RegExp) => page.getByRole("button", { name, exact: true });
const panel = page.getByRole("complementary");
const drawing = page.getByRole("group", { name: "The drawing" });

// The page as the window makes it now.
async function widen(width: number) {
  const box = document.querySelector<HTMLElement>("div[style*='width']")!;
  box.style.width = `${width}px`;
  await aMoment();
}

function hideElsewhere() {
  localStorage.setItem("combraton.workflow-panel", "hidden");
  window.dispatchEvent(new StorageEvent("storage", { key: "combraton.workflow-panel" }));
  return aMoment();
}

// The example, with its run at its end, so that every step can be tried another way.
function ended(name: string) {
  const live = liveExample(name);
  const endedAt = "2026-12-24T10:20:00.000Z";
  live.change((run) => ({
    ...run,
    state: "done",
    endedAt,
    steps: run.steps.map((step) => ({ ...step, state: "done", endedAt })),
  }));
  return live;
}

const typedWords = "use the short form";
const field = (name: string) => page.getByRole("textbox", { name });
const note = "What should be different this time?";

async function openTemplate() {
  await openPlan();
  await button("Save as template").click();
  await button("Make a template of it").click();
}

interface Form {
  readonly example: string;
  readonly open: () => Promise<void>;
  readonly name: string;
}

const forms: Readonly<Record<string, Form>> = {
  "the note of “Redo this step”": {
    example: "one-step",
    open: () => button("Redo this step").click(),
    name: note,
  },
  "“Change the drawing”": {
    example: "edit-commands",
    open: openPlan,
    name: "What should be different?",
  },
  "“Save as template” of a draft": { example: "edit-commands", open: openTemplate, name: "Name" },
  "“Save as template” of a run": { example: "done", open: openTemplate, name: "Name" },
};

describe.each(Object.entries(forms))("words in %s", (_which, { example, open, name }) => {
  it("stay while the page gets narrow and wide again", async () => {
    await using _screen = await ended(example).show();
    await open();
    await field(name).fill(typedWords);
    await widen(800);
    await expect.element(field(name)).toHaveValue(typedWords);
    await widen(1152);
    await expect.element(field(name)).toHaveValue(typedWords);
  });

  it("stay when the panel is hidden in another window", async () => {
    using _panel = rememberPanel("shown");
    await using _screen = await ended(example).show();
    await open();
    await field(name).fill(typedWords);
    await hideElsewhere();
    await expect.element(field(name)).toHaveValue(typedWords);
  });
});

it("brings the words to the whole workflow back with the panel", async () => {
  await using _screen = await liveExample("edit-commands").show();
  const box = field("To the whole workflow");
  await box.fill(typedWords);
  await widen(800);
  await expect.element(panel).not.toBeInTheDocument();
  await button("Show the whole workflow").click();
  await expect.element(box).toHaveValue(typedWords);
  await box.fill("");
});

describe("a panel that came by itself", () => {
  it.each(["one-step", "done"])("goes where nothing is written in it: %s", async (example) => {
    using _panel = rememberPanel("shown");
    await using _screen = await ended(example).show();
    await expect.element(panel).toBeVisible();
    await widen(800);
    await expect.element(panel).not.toBeInTheDocument();
    await widen(1152);
    await expect.element(panel).toBeVisible();
    await hideElsewhere();
    await expect.element(panel).not.toBeInTheDocument();
  });

  it("can be left with words in it, and does not come back over a narrow drawing", async () => {
    await using _screen = await ended("one-step").show();
    await button("Redo this step").click();
    await field(note).fill(typedWords);
    await widen(800);
    // Escape keeps the words. Only the button in the panel leads away from them.
    await userEvent.keyboard("{Escape}");
    await expect.element(field(note)).toHaveValue(typedWords);
    await button("Show the drawing").click();
    await expect.element(panel).not.toBeInTheDocument();
    await expect.element(drawing).toBeVisible();
    await button("Show the whole workflow").click();
    await button("Show the drawing").click();
    await expect.element(panel).not.toBeInTheDocument();
  });

  it("holds the words of a step that was opened too", async () => {
    const place: Partial<WorkPlace> = { stepId: "build" };
    using _panel = rememberPanel("shown");
    await using _screen = await liveExample("done").show(place);
    await button("Redo this step").click();
    await field(note).fill(typedWords);
    await widen(800);
    await widen(1152);
    await hideElsewhere();
    await expect.element(field(note)).toHaveValue(typedWords);
  });
});
