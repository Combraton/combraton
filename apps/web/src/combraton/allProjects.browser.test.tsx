// The page of one project and that of all of them in the whole app, and the ways that lead there.
import type * as Context from "effect/Context";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

// The pages load late, and their first transform takes longer than a test may.
import "../components/ChatView";
import "./pages";
import type { FakeDriver } from "../../test/fakeEnvironment";
import { PROJECT_ID, threadWithHistory } from "../../test/fakeEnvironment";
import { aMoment } from "./liveExample";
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

type App = Awaited<ReturnType<typeof wholeApp>>;

const given = { threads: [threadWithHistory("plain", 3)], works: ["permission", "done"] };
const at = (screen: App) => screen.router.state.location.pathname;
const title = (name: string) => page.getByRole("heading", { level: 1, name, exact: true });
const table = () => page.getByRole("table", { name: "All projects" });
const nameOfProject = "render";

describe("the way to the page of a project", () => {
  it.each([
    { where: "a chat", address: addressOf.chat("plain") },
    { where: "the drawing of a chat", address: addressOf.drawing("plain") },
    { where: "a drawing", address: addressOf.work("permission") },
    { where: "the memory", address: addressOf.project("memory") },
  ])("is its name in the top line of $where, and Back leads there again", async ({ address }) => {
    await using screen = await wholeApp(address, given);
    await page.getByRole("main").getByRole("button", { name: nameOfProject, exact: true }).click();
    await expect.element(title(nameOfProject)).toBeVisible();
    expect(at(screen)).toBe(addressOf.project("work"));
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect.poll(() => at(screen)).toBe(address);
  });

  it("is one more press of the minus key on a drawing at its smallest", async () => {
    await using screen = await wholeApp(addressOf.work("done"), given);
    const smaller = page.getByRole("button", { name: /^Zoom out/ });
    await expect.element(smaller).toBeVisible();
    await aMoment();
    for (let press = 0; press < 12; press++) {
      if (smaller.element().getAttribute("aria-label") !== "Zoom out") break;
      await userEvent.keyboard("-");
      await aMoment();
    }
    await expect.element(smaller).toHaveAccessibleName("Zoom out to the project");
    expect(at(screen)).toBe(addressOf.work("done"));
    // Neither a key that is held down nor the wheel leaves the drawing.
    const drawing = page.getByRole("group", { name: "The drawing" }).element();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "-", code: "Minus", repeat: true }));
    drawing.dispatchEvent(
      new WheelEvent("wheel", { deltaY: 400, ctrlKey: true, bubbles: true, cancelable: true }),
    );
    await aMoment();
    expect(at(screen)).toBe(addressOf.work("done"));
    await userEvent.keyboard("-");
    await expect.element(title(nameOfProject)).toBeVisible();
    expect(at(screen)).toBe(addressOf.project("work"));
  });
});

describe("the page of a project", () => {
  it("shows its work and its chats, and opens them", async () => {
    await using screen = await wholeApp(addressOf.project("work"), given);
    const now = page.getByRole("region", { name: "Now" });
    const earlier = page.getByRole("region", { name: "Earlier" });
    await expect.element(now.getByText(/needs? you$/)).toBeVisible();
    await expect.element(earlier.getByText("Finished, not checked")).toBeVisible();
    await now.getByRole("button").first().click();
    await expect.poll(() => at(screen)).toBe(addressOf.work("permission"));
  });

  it("starts a chat with Workflow chosen", async () => {
    await using screen = await wholeApp(addressOf.project("work"), given);
    await page.getByRole("button", { name: "New workflow" }).click();
    await expect.poll(() => at(screen)).toMatch(/^\/draft/);
    const choice = page.getByRole("button", { name: "Workflow", exact: true, pressed: true });
    await expect.element(choice).toBeVisible();
  });
});

describe("the page of all projects", () => {
  it("opens from the foot of the sidebar, and its rows lead to their projects", async () => {
    await using screen = await wholeApp(addressOf.chat("plain"), given);
    await page.getByRole("button", { name: "All projects", exact: true }).click();
    await expect.element(table()).toBeVisible();
    await expect.element(page.getByText("1 thing needs you")).toBeVisible();
    const row = table().getByRole("row").nth(1);
    await expect.element(row.getByText("Codex asks to run a command.")).toBeVisible();
    await row.getByRole("button", { name: nameOfProject }).click();
    await expect.poll(() => at(screen)).toBe(addressOf.project("work"));
  });

  it("opens what the app has for a new folder", async () => {
    await using _ = await wholeApp("/projects", given);
    await page.getByRole("button", { name: "Open a folder" }).click();
    await expect.element(page.getByRole("dialog")).toBeVisible();
  });
});

it("the page of a project that is gone says so, and leads to all projects", async () => {
  await using screen = await wholeApp(addressOf.project("work").replace(PROJECT_ID, "gone"), given);
  const main = page.getByRole("main");
  await expect.element(main.getByText("This project is not in the app.")).toBeVisible();
  await expect.element(title("Project")).toBeVisible();
  await expect.element(main.getByRole("button", { name: "New workflow" })).not.toBeInTheDocument();
  await main.getByRole("button", { name: "All projects" }).click();
  await expect.poll(() => at(screen)).toBe("/projects");
});

it("the small button at the foot of the sidebar has the app's tooltip, not the browser's", async () => {
  await using _ = await wholeApp(addressOf.chat("plain"), given);
  const choices = page.getByRole("combobox", { name: "Projects", exact: true });
  await expect.element(choices).toBeVisible();
  expect(choices.element().hasAttribute("title")).toBe(false);
  await choices.hover();
  await expect
    .poll(() => document.querySelector('[data-slot="tooltip-popup"]')?.textContent)
    .toBe("Projects");
  await choices.click();
  await expect.element(page.getByPlaceholder("Search projects...")).toBeVisible();
});
