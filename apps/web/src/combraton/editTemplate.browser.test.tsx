// Changing a template on the canvas: its words, saving, and what is said before something is lost.
import "../index.css";

import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { button, nameField, openTemplates as open, question } from "./templatesExample";

describe("a template on the canvas", () => {
  it("opens from its card, and a built-in one is saved as a copy", async () => {
    await using place = await open("templates", null);
    await button("Edit Build, then review").click();
    await expect.element(nameField()).toHaveValue("Build, then review (yours)");
    await expect.element(page.getByText("Saved as your own copy.", { exact: false })).toBeVisible();
    await nameField().fill("Mine");
    await button("Save template").click();
    await expect.element(page.getByRole("status").getByText(/own copy/)).toBeVisible();
    expect(place.saved).toMatchObject([{ replaces: null, workflow: { name: "Mine" } }]);
    expect(place.saved[0]).not.toHaveProperty("seen");
    expect(place.address()).toBe("");
  });

  it("changes a step in the same panel as a draft, and one click takes it back", async () => {
    await using place = await open("templates", "retry-failed-messages&step=none");
    await expect.element(page.getByText("This step is not in the drawing any more.")).toBeVisible();
    await button("Close").click();
    expect(place.address()).toBe("?template=retry-failed-messages");
    await button("Add an agent").click();
    await expect.poll(place.address).toMatch(/&step=/);
    await button("Undo").first().click();
    await button(/^Close/).click();
    // Nothing is left of the change, so nothing is asked.
    await button("Cancel").click();
    await expect.element(page.getByRole("button", { name: /^Use/ }).first()).toBeVisible();
    await expect.element(question()).not.toBeInTheDocument();
  });

  it("can add, change and remove what it asks for", async () => {
    await using place = await open("templates", "build-then-review");
    await button("What should be built?").click();
    const dialog = page.getByRole("dialog", { name: "What it asks each time" });
    await dialog.getByRole("textbox", { name: "Question" }).fill("What shall it do?");
    await dialog.getByRole("textbox", { name: "Key" }).fill("two words");
    await userEvent.keyboard("{Enter}");
    await expect.element(dialog.getByText(/Use letters, numbers/)).toBeVisible();
    // A key that cannot be taken is not dropped without a word.
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect.element(dialog.getByRole("textbox", { name: "Key" })).toHaveFocus();
    await dialog.getByRole("textbox", { name: "Key" }).fill("wish");
    await userEvent.keyboard("{Escape}");
    await expect.element(dialog).not.toBeInTheDocument();
    await button("Which command proves it?").click();
    await dialog.getByRole("button", { name: "Remove this blank" }).click();
    await button("Save template").click();
    await expect.poll(() => place.saved.length).toBe(1);
    const { workflow } = place.saved[0]!;
    expect(workflow.blanks).toMatchObject([{ id: "wish", ask: "What shall it do?" }]);
    expect(JSON.stringify(workflow.steps)).toContain("Build {{wish}}.");
    expect(JSON.stringify(workflow.steps)).toContain('"command":"npm test"');
  });

  it("shows the key of what it asks for to the mouse and to the keyboard", async () => {
    await using _place = await open("templates", "build-then-review");
    const pill = button("What should be built?");
    await pill.hover();
    await expect.element(page.getByText("{{what}}", { exact: true })).toBeVisible();
    await nameField().click();
    await expect.element(page.getByText("{{what}}", { exact: true })).not.toBeInTheDocument();
    await userEvent.keyboard("{Tab}{Tab}");
    await expect.element(pill).toHaveFocus();
    await expect.element(page.getByText("{{what}}", { exact: true })).toBeVisible();
  });

  it("cannot be saved while a rule is broken, and says which", async () => {
    await using _place = await open("template-broken", "build-then-review");
    await expect.element(button("Save template")).toBeDisabled();
    await expect.element(page.getByText(/^Save is off\. /)).toBeVisible();
    await expect.element(page.getByText(/before it can be saved/).first()).toBeInTheDocument();
  });
});

describe("the room for the drawing", () => {
  it("begins under the strip, not under the column at the left, where it does not reach that", async () => {
    await using _place = await open("templates", "fix-double-messages");
    const card = page.getByRole("button", { name: /^Trace how messages send/ });
    await expect.element(card).toBeVisible();
    const topOf = (one: ReturnType<typeof button>) => one.element().getBoundingClientRect().top;
    await expect.poll(() => topOf(card) < topOf(button("Change the summary"))).toBe(true);
    await page.viewport(700, 900);
    await expect.poll(() => topOf(card) > topOf(button("Change the summary"))).toBe(true);
  });
});

describe("what is not saved", () => {
  it("is asked about once, on every way out, and stays when the person stays", async () => {
    await using _place = await open("templates", null);
    await button("Edit Build, then review").click();
    await nameField().fill("Mine");
    await button("Cancel").click();
    await question().getByRole("button", { name: "Stay here" }).click();
    await expect.element(nameField()).toHaveValue("Mine");
    await button("Memory").click();
    await question().getByRole("button", { name: "Leave without saving" }).click();
    await expect.element(button("Edit Build, then review")).toBeVisible();
    await button("Edit Build, then review").click();
    await expect.element(nameField()).toHaveValue("Build, then review (yours)");
  });

  it("is still there after a reload, and steps open without a question", async () => {
    await using place = await open("templates", "build-then-review");
    await nameField().fill("Mine");
    await page
      .getByRole("button", { name: /^Build the change/ })
      .first()
      .click();
    await expect.poll(place.address).toContain("step=build");
    await expect.element(question()).not.toBeInTheDocument();
    const [kept] = Object.values({ ...sessionStorage }).filter((one) => one.includes("Mine"));
    expect(kept).toBeDefined();
  });

  it("does not go over what somebody else did before the person says so", async () => {
    await using place = await open("template-changed", "fix-double-messages");
    await nameField().fill("Mine");
    await button("Save template").click();
    await expect.element(page.getByText(/^Somebody changed “/)).toBeVisible();
    await expect.element(button("Save template")).toBeDisabled();
    await button("Take theirs").click();
    await expect
      .element(page.getByRole("textbox", { name: "Use it when" }))
      .toHaveValue("Somebody else wrote this.");
    await button("Undo").first().click();
    await expect.element(nameField()).toHaveValue("Mine");
    expect(place.saved[0]).toMatchObject({ replaces: "fix-double-messages" });
    expect(place.saved[0]?.seen?.name).not.toBe("Mine");
  });

  it("can become a new one when the template was removed", async () => {
    await using place = await open("template-gone", "fix-double-messages");
    await nameField().fill("Mine");
    await button("Save template").click();
    await expect.element(page.getByText("“Mine” was removed since you opened it.")).toBeVisible();
    await button("Save it as a new one").click();
    await expect.poll(() => place.saved.length).toBe(2);
    expect(place.saved[1]).toMatchObject({ replaces: null, workflow: { name: "Mine" } });
  });
});

describe("a new template", () => {
  it("opens on the canvas when the agent has drawn it, and is asked about before it is lost", async () => {
    await using place = await open("templates", null);
    await button("New template").click();
    await button(/^Describe it/).click();
    await page.getByRole("textbox", { name: /What is the template for/ }).fill("Fix a bug");
    await button("Write the template").click();
    await expect.element(nameField()).toHaveValue("Build, then review");
    expect(place.address()).toMatch(/^\?template=new-/);
    await button("Cancel").click();
    await expect.element(question()).toBeVisible();
  });

  it("opens from one of the workflows, with its title and what the person ticked", async () => {
    await using place = await open("templates", null, { projectId: "fernpost" });
    await button("New template").click();
    await button("From one of your workflows").click();
    await page.getByRole("combobox", { name: "Which drawing?" }).selectOptions("edit");
    const all = page.getByRole("group", { name: "What is different each time?" });
    const tick = all.getByRole("checkbox", { name: /^npm / }).first();
    await expect.element(tick).not.toBeChecked();
    await tick.click();
    await button("Make a template of it").click();
    await expect.element(nameField()).toHaveValue("Retry failed pickup messages");
    await button("Save template").click();
    await expect.poll(() => place.saved.length).toBe(1);
    const { useWhen, blanks, steps } = place.saved[0]!.workflow;
    expect(useWhen).toBe("You want the same steps again.");
    // It asks for what was ticked, and for nothing else.
    expect(blanks).toHaveLength(1);
    expect(blanks[0]?.example).toMatch(/^npm /);
    expect(JSON.stringify(steps)).toContain(`"command":"{{${blanks[0]?.id}}}"`);
  });

  it("opens from a file with faults to be mended", async () => {
    await using _place = await open("templates", null);
    await button("New template").click();
    await page.getByRole("dialog").getByRole("button", { name: /file/ }).last().click();
    const broken = {
      format: "combraton.workflow/1",
      name: "From a file",
      summary: "",
      useWhen: "",
    };
    const text = JSON.stringify({ ...broken, blanks: [], steps: [], loops: [] });
    await page.getByRole("dialog").getByRole("textbox").fill(text);
    await button("Read it").click();
    await expect.element(page.getByText(/^“From a file” cannot be saved yet\./)).toBeVisible();
    await button("Open it and fix").click();
    await expect.element(nameField()).toHaveValue("From a file");
    await expect.element(button("Save template")).toBeDisabled();
  });

  it("says so when this window does not have it", async () => {
    await using _place = await open("templates", "new-lost");
    await expect.element(page.getByText(/this window does not have it/)).toBeVisible();
    await button("See the templates").click();
    await expect.element(button("New template")).toBeVisible();
  });
});
