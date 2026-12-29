// The fields of a step: who does it in one row, a list of models to search in, and the rest closed.
import type { Host } from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { aMoment, liveExample } from "./liveExample";
import {
  modelButton,
  modelSearch,
  modelsShown,
  nameField,
  nameInHead,
  pickModel,
  pressInMenu,
  rename,
} from "./stepForm";

const button = (name: string | RegExp) => page.getByRole("button", { name, exact: true });
const panel = page.getByRole("complementary");
const told = () => page.getByRole("textbox", { name: "What it is told" });
const line = (label: string) =>
  panel.getByText(label, { exact: true }).first().element().closest("details")!;
const card = (stepId: string) => document.querySelector<HTMLElement>(`[data-step="${stepId}"]`)!;

const many = ["Haiku 5.5", "Opus 5.6", "Sonnet 5.5", "Sonnet 5.5 with a very long name of its own"];
const plain = fakeHost(() => undefined);
const manyModels: Partial<Host> = {
  agents: plain.agents.map((one) =>
    one.agent === "claude"
      ? {
          ...one,
          models: many.map((name) => ({
            model: `claude-${name.toLowerCase().replaceAll(/[ .]/g, "-")}`,
            name,
            efforts: one.models[0]!.efforts!.filter(
              ({ effort }) => effort !== "high" || !name.startsWith("Haiku"),
            ),
          })),
        }
      : one,
  ),
};
const edit = (host: Partial<Host> = {}) => liveExample("edit", () => ({}), { host });

// The page as the window makes it now.
async function widen(width: number) {
  document.querySelector<HTMLElement>("div[style*='width']")!.style.width = `${width}px`;
  await aMoment();
}

describe("the row with the agent, the model and the effort", () => {
  it("is one row, and stands over what the step is told", async () => {
    await using _screen = await edit().show({ stepId: "build" });
    const tops = ["Agent", "Model", "Effort"].map(
      (name) =>
        page.getByRole("combobox", { name, exact: true }).element().getBoundingClientRect().top,
    );
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(1);
    expect(tops[0]).toBeLessThan(told().element().getBoundingClientRect().top);
  });

  it("searches the models with the keyboard alone, and Escape closes only the list", async () => {
    await using _screen = await edit(manyModels).show({ stepId: "plan" });
    (modelButton().element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(modelSearch()).toHaveFocus();
    expect(modelsShown()).toEqual(["Claude Opus 5.6 (usual)", ...many]);
    await userEvent.keyboard("5.5 son");
    expect(modelsShown()).toEqual(many.slice(2));
    await userEvent.keyboard("x");
    await expect.element(page.getByText("No model has “5.5 sonx” in its name.")).toBeVisible();
    // The first one empties the field, as in every search.
    await userEvent.keyboard("{Escape}");
    await expect.element(modelSearch()).toHaveValue("");
    await userEvent.keyboard("{Escape}");
    await expect.element(modelSearch()).not.toBeInTheDocument();
    await expect.element(modelButton()).toHaveFocus();
    await expect.element(told()).toBeVisible();
    await userEvent.keyboard("{Enter}");
    await expect.element(modelSearch()).toHaveFocus();
    await userEvent.keyboard("son{ArrowDown}{Enter}");
    await expect.element(modelButton()).toHaveTextContent(many[3]!);
    await expect.element(modelButton()).toHaveFocus();
  });

  it("says when the next model does not offer the effort, and forgets that with the step", async () => {
    await using _screen = await edit(manyModels).show({ stepId: "review" });
    await page.getByRole("combobox", { name: "Effort" }).selectOptions("High");
    await pickModel("haiku");
    const lost = panel.getByText(/^Haiku 5\.5 does not offer the effort High\./);
    await expect.element(lost).toBeVisible();
    card("read").querySelector("button")!.click();
    await expect.element(nameInHead("Read how sending works")).toBeVisible();
    await expect.element(lost).not.toBeInTheDocument();
  });
});

describe("what a step says in closed lines", () => {
  it("opens with a press and stays open while the drawing changes", async () => {
    await using _screen = await edit().show({ stepId: "plan" });
    const files = line("Files");
    const says = () => files.querySelector("summary")!.textContent;
    expect([files.open, says()]).toEqual([false, "FilesIt only reads files"]);
    files.querySelector("summary")!.click();
    await page
      .getByRole("combobox", { name: "What it may do with files" })
      .selectOptions("It may change files");
    await expect.poll(says).toBe("FilesIt may change files");
    await aMoment();
    expect(files.open).toBe(true);
  });

  it("opens the line that is wrong by itself", async () => {
    await using _screen = await liveExample("edit-wrong-order").show({ stepId: "review" });
    await expect.element(panel.getByText("You can run when that is mended.").first()).toBeVisible();
    expect(line("Starts after").open).toBe(true);
    expect(line("Hands on").open).toBe(false);
  });
});

describe("the small menu of a step", () => {
  it("is walked with the arrow keys, and Escape closes only the menu", async () => {
    await using _screen = await edit().show({ stepId: "build" });
    const opener = button("More for this step");
    (opener.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    const entry = (name: string) => page.getByRole("menuitem", { name });
    await expect.element(entry("Rename")).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}");
    await expect.element(entry("A question to you")).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    await expect.element(entry("Rename")).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await expect.element(entry("Rename")).not.toBeInTheDocument();
    await expect.element(opener).toHaveFocus();
    await expect.element(told()).toBeVisible();
  });

  it("makes the name a field, that Enter ends", async () => {
    await using _screen = await edit().show({ stepId: "build" });
    await expect.element(nameField()).not.toBeInTheDocument();
    await rename();
    await userEvent.keyboard("Build it well{Enter}");
    await expect.element(nameField()).not.toBeInTheDocument();
    await expect.element(nameInHead("Build it well")).toBeVisible();
  });

  it("moves a step", async () => {
    await using _screen = await liveExample("edit-commands").show({ stepId: "all" });
    await pressInMenu("Move earlier");
    await expect.element(panel.getByText("Nothing, it is the first step")).toBeVisible();
  });
});

describe("the card of a step in a draft", () => {
  it("shows the model and the effort that are used, also where nobody chose them", async () => {
    await using _screen = await edit().show({ stepId: "read" });
    await expect.poll(() => card("read").textContent).toContain("Opus 5.6, Medium");
    const before = card("read").getBoundingClientRect().height;
    await page.getByRole("combobox", { name: "Effort" }).selectOptions("High");
    await expect.poll(() => card("read").textContent).toContain("Opus 5.6, High");
    expect(card("read").getBoundingClientRect().height).toBe(before);
  });

  it("cuts a long name and stays as high", async () => {
    await using _screen = await edit(manyModels).show({ stepId: "review" });
    const before = card("review").getBoundingClientRect().height;
    await pickModel("very long");
    const words = page.getByText(`${many[3]}, Medium`).first();
    await expect.element(words).toBeVisible();
    expect(card("review").getBoundingClientRect().height).toBe(before);
    expect(words.element().scrollHeight).toBeGreaterThan(words.element().clientHeight);
  });
});

describe("what is typed in a step", () => {
  it("stays while the page gets narrow and wide again", async () => {
    await using _screen = await edit().show({ stepId: "build" });
    await (await rename()).fill("Build it well");
    await told().fill("Take the short way");
    await widen(800);
    await expect.element(told()).toHaveValue("Take the short way");
    await expect.element(nameField()).toHaveValue("Build it well");
    await widen(1152);
    await expect.element(told()).toHaveValue("Take the short way");
    await expect.element(nameField()).toHaveValue("Build it well");
  });
});
