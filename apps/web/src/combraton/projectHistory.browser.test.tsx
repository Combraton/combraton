// The ways out of a template that is changed, with the browser's own history.
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import type * as Context from "effect/Context";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

// The pages load late, and their first transform takes longer than a test may.
import "../components/ChatView";
import "./pages";
import type { FakeDriver } from "../../test/fakeEnvironment";
import { threadWithHistory } from "../../test/fakeEnvironment";
import { aMoment } from "./liveExample";
import { nameInHead, rename } from "./stepForm";
import { button, nameField, question } from "./templatesExample";
import { addressOf, wholeApp } from "./wholeAppExample";

// oxlint-disable-next-line combraton/no-mock-soup-in-tests -- the socket is the only thing replaced, as in the tests of ChatView; places and keys go through the real app
vi.mock("../../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { fakeDriver }, Layer] = await Promise.all([
    importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
    import("../../test/fakeEnvironment"),
    import("effect/Layer"),
  ]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
});

const usual = "Build, then review";
const chat = addressOf.chat("plain");
const list = addressOf.project("templates");
const editor = `${list}?template=build-then-review`;
const given = { threads: [threadWithHistory("plain", 3)], inBrowser: true };

/** The whole address, with the template and its step. */
const at = () => window.location.pathname + window.location.search;
const cameTo = (address: string) => expect.poll(at).toBe(address);
const escape = () => userEvent.keyboard("{Escape}");
const link = (name: string) =>
  page.getByRole("navigation", { name: /project$/ }).getByRole("button", { name });
const title = (name: string) => page.getByRole("heading", { level: 1, name, exact: true });
const card = (name: string) => page.getByRole("button", { name: new RegExp(`^${name}`) });
const told = () => page.getByRole("textbox", { name: "What it is told" });

// Where a second step back or a question would show, had there been one.
async function staysAt(address: string) {
  await aMoment();
  await aMoment();
  expect(at()).toBe(address);
  expect(page.getByRole("dialog").elements()).toEqual([]);
}

async function edit() {
  await button(`Edit ${usual}`).click();
  await expect.element(title("Edit template")).toBeVisible();
  await cameTo(editor);
}

async function openStep(name: string, id: string) {
  await card(name).first().click();
  await cameTo(`${editor}&step=${id}`);
  await expect.element(nameInHead(name)).toBeVisible();
  await expect.element(told()).toBeVisible();
}

// From the chat to the templates, and into one of them.
async function comeToTemplate(more: object = {}) {
  const screen = await wholeApp(chat, { ...given, ...more });
  await link("Templates").click();
  await cameTo(list);
  await edit();
  return screen;
}

describe("the way out of a template", () => {
  it("is one page, however it is walked", async () => {
    await using _ = await comeToTemplate();
    await openStep("Build the change", "build");
    await escape();
    await cameTo(editor);
    await expect.element(told()).not.toBeInTheDocument();
    await escape();
    await cameTo(list);
    await staysAt(list);
    await link("Templates").click();
    await cameTo(chat);
    await link("Templates").click();
    await edit();
    await button("Cancel").click();
    await cameTo(list);
    window.history.back();
    await cameTo(chat);
    await expect.element(title("Edit template")).not.toBeInTheDocument();
  });

  it("is one press of Back after several steps", async () => {
    await using _ = await comeToTemplate();
    await openStep("Build the change", "build");
    await openStep("Review the change", "review");
    await button("Back").click();
    await cameTo(list);
    await staysAt(list);
  });

  it.each(["the lit link", "Back", "Escape"])("does not lead in again by %s", async (way) => {
    await using _ = await comeToTemplate();
    await openStep("Build the change", "build");
    await button("Cancel").click();
    await cameTo(list);
    await expect.element(title("Templates")).toBeVisible();
    if (way === "Escape") await escape();
    else await (way === "Back" ? button("Back") : link("Templates")).click();
    await cameTo(chat);
  });

  it("does not lead in again after a save", async () => {
    const { listTemplates } = callsOf("setup");
    const saveTemplate = async () => ({
      template: (await listTemplates({ projectId: "any" })).templates[0]!,
      problems: [],
    });
    await using _ = await comeToTemplate({ project: { saveTemplate } });
    await nameField().fill("Mine");
    await openStep("Build the change", "build");
    await button("Save template").click();
    await cameTo(list);
    await expect.element(page.getByText(/^Saved/).first()).toBeVisible();
    await escape();
    await cameTo(chat);
  });

  it("goes out of it for good by the link of the editor too", async () => {
    await using _ = await comeToTemplate();
    await openStep("Build the change", "build");
    await link("Templates").click();
    await cameTo(list);
    await staysAt(list);
    await escape();
    await cameTo(chat);
  });

  it.each(["setup", "rules"])("goes back to the list that was opened at its %s", async (part) => {
    const there = addressOf.project(part);
    await using screen = await wholeApp(chat, given);
    await expect.element(link("Templates")).toBeVisible();
    await screen.router.navigate({ to: there });
    await cameTo(there);
    await edit();
    await button("Cancel").click();
    await cameTo(there);
    await escape();
    await cameTo(chat);
  });

  it("goes to the list where the template was opened by its address", async () => {
    await using _ = await wholeApp(`${editor}&step=build`, given);
    await expect.element(told()).toBeVisible();
    await button("Cancel").click();
    await cameTo(list);
    await button("Back").click();
    await expect.poll(at).not.toContain("/project/");
  });
});

describe("Escape while a template has unsaved changes", () => {
  it("does nothing, and leaves once they are taken back", async () => {
    await using _ = await comeToTemplate();
    await nameField().fill("Mine");
    await title("Edit template").click();
    await escape();
    await staysAt(editor);
    await button("Back").click();
    await question().getByRole("button", { name: "Stay here" }).click();
    await cameTo(editor);
    await nameField().fill(`${usual} (yours)`);
    await title("Edit template").click();
    await escape();
    await cameTo(list);
  });

  it("closes the panel of a changed step, and goes no further", async () => {
    await using _ = await comeToTemplate();
    await openStep("Build the change", "build");
    await (await rename()).fill("Build it well");
    await escape();
    await cameTo(editor);
    await expect.element(told()).not.toBeInTheDocument();
    await escape();
    await escape();
    await staysAt(editor);
    await expect.element(told()).not.toBeInTheDocument();
    for (const leave of [button("Cancel"), button("Back")]) {
      await leave.click();
      await question().getByRole("button", { name: "Stay here" }).click();
      await cameTo(editor);
    }
    await link("Templates").click();
    await question().getByRole("button", { name: "Leave without saving" }).click();
    await cameTo(list);
  });

  it("does nothing where the change left every field empty", async () => {
    await using _ = await comeToTemplate();
    await nameField().fill("");
    await page.getByRole("textbox", { name: "Use it when" }).fill("");
    await escape();
    await staysAt(editor);
    await nameField().fill("Mine");
    await button("Cancel").click();
    await question().getByRole("button", { name: "Leave without saving" }).click();
    await cameTo(list);
  });
});
