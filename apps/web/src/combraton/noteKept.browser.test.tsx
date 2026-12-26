// A note for the memory that was typed and not saved is still there when the person comes back to it.
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import type * as Context from "effect/Context";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

// The pages load late, and their first transform takes longer than a test may.
import "../components/ChatView";
import "./pages";
import type { FakeDriver } from "../../test/fakeEnvironment";
import { threadWithHistory } from "../../test/fakeEnvironment";
import { button } from "./templatesExample";
import { places } from "./unsavedPlaces";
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

const place = "Your note for the memory of render";
const text = () => page.getByLabelText("What agents should know");
const files = () => page.getByLabelText("Files it is about");
const dialog = () => page.getByRole("dialog");
const memoryLink = () =>
  page.getByRole("navigation", { name: /project$/ }).getByRole("button", { name: "Memory" });

async function comeToMemory(project: object = {}) {
  const threads = [threadWithHistory("plain", 3)];
  const given = { threads, project, inBrowser: true };
  const screen = await wholeApp(addressOf.chat("plain"), given);
  await memoryLink().click();
  await expect.element(button("Add a note")).toBeVisible();
  return screen;
}

const ways = {
  Escape: () => userEvent.keyboard("{Escape}"),
  "a click beside it": () => userEvent.click(dialog(), { position: { x: -40, y: 5 }, force: true }),
  "the browser's back": async () => {
    window.history.back();
    await expect.element(button("Add a note")).not.toBeInTheDocument();
    await memoryLink().click();
  },
};

it.each(["Escape", "a click beside it", "the browser's back"] as const)(
  "keeps a new note over %s, until Cancel",
  async (way) => {
    await using _ = await comeToMemory();
    await button("Add a note").click();
    await page.getByRole("button", { name: "Rejected" }).click();
    await text().fill("Only cash.");
    await files().fill("src/pay.ts");
    await ways[way]();
    await expect.element(dialog()).not.toBeInTheDocument();
    expect(places()).toEqual([place]);
    await button("Add a note").click();
    await expect.element(text()).toHaveValue("Only cash.");
    await expect.element(files()).toHaveValue("src/pay.ts");
    await expect
      .element(page.getByRole("button", { name: "Rejected" }))
      .toHaveAttribute("aria-pressed", "true");
    await button("Cancel").click();
    await expect.poll(places).toEqual([]);
    await button("Add a note").click();
    await expect.element(text()).toHaveValue("");
    await button("Cancel").click();
  },
);

it("forgets a note once it is saved, also when its window was closed meanwhile", async () => {
  let answer = () => {};
  const saveMemory = () => new Promise((done) => (answer = () => done({ memoryId: "new-1" })));
  await using _ = await comeToMemory({ saveMemory });
  await button("Add a note").click();
  await text().fill("Only cash.");
  await button("Save").click();
  await userEvent.keyboard("{Escape}");
  await expect.element(dialog()).not.toBeInTheDocument();
  expect(places()).toEqual([place]);
  answer();
  await expect.poll(places).toEqual([]);
  await button("Add a note").click();
  await expect.element(text()).toHaveValue("");
  await button("Cancel").click();
});

it("keeps a note that failed to save, and what a changed note says", async () => {
  const { listMemory } = callsOf("memory");
  const saveMemory = () => Promise.reject(new Error("away"));
  await using _ = await comeToMemory({ listMemory, saveMemory });
  await button("Add a note").click();
  await text().fill("Only cash.");
  await button("Save").click();
  await expect.element(dialog().getByRole("alert")).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(dialog()).not.toBeInTheDocument();
  await button("Change").first().click();
  // Another note, with its own words.
  await expect.element(text()).not.toHaveValue("Only cash.");
  const before = (text().element() as HTMLTextAreaElement).value;
  await text().fill("Other words.");
  await userEvent.keyboard("{Escape}");
  await button("Change").first().click();
  await expect.element(text()).toHaveValue("Other words.");
  await button("Cancel").click();
  await button("Change").first().click();
  await expect.element(text()).toHaveValue(before);
  await button("Cancel").click();
  await button("Add a note").click();
  await expect.element(text()).toHaveValue("Only cash.");
  await button("Cancel").click();
  await expect.poll(places).toEqual([]);
});
