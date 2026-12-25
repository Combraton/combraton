// The sidebar folds while a panel leaves too little of the drawing. And the command window finds ours.
import type * as Context from "effect/Context";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

// The pages load late, and their first transform takes longer than a test may.
import "../components/ChatView";
import "./pages";
import type { FakeDriver } from "../../test/fakeEnvironment";
import { threadWithHistory } from "../../test/fakeEnvironment";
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

const given = { threads: [threadWithHistory("plain", 3)], works: ["permission", "done"] };
const sidebar = () =>
  document.querySelector("[data-slot='sidebar-wrapper']")?.getAttribute("data-sidebar-state");
const toggle = () => userEvent.keyboard("{ControlOrMeta>}b{/ControlOrMeta}");
const drawing = () => page.getByRole("group", { name: "The drawing" });

// Opens the panel of the first step, or closes it.
async function panel(isOpen: boolean) {
  if (isOpen) await drawing().element().querySelector<HTMLElement>("[data-step] button")!.click();
  else await page.getByRole("complementary").getByRole("button", { name: "Close" }).click();
  const found = expect.element(page.getByRole("complementary"));
  await (isOpen ? found.toBeVisible() : found.not.toBeInTheDocument());
}

async function onDrawing(width: number) {
  localStorage.removeItem("chat_thread_sidebar_open");
  const screen = await wholeApp(addressOf.work("done"), { ...given, width });
  await expect.element(drawing()).toBeVisible();
  await expect.poll(sidebar).toBe("expanded");
  return screen;
}

describe("the sidebar beside a panel", () => {
  it("folds while the panel leaves less than 700 for the drawing, and comes back", async () => {
    await using _ = await onDrawing(1440);
    await panel(true);
    await expect.poll(sidebar).toBe("collapsed");
    // A page that is opened anew has the sidebar as the person left it.
    expect(localStorage.getItem("chat_thread_sidebar_open")).not.toBe("false");
    await panel(false);
    await expect.poll(sidebar).toBe("expanded");
  });

  it("stays where there is room for both", async () => {
    await using _ = await onDrawing(1680);
    await panel(true);
    await aMoment();
    expect(sidebar()).toBe("expanded");
  });

  it("stays as the person puts it while the panel is open", async () => {
    await using _ = await onDrawing(1440);
    await panel(true);
    await expect.poll(sidebar).toBe("collapsed");
    await toggle();
    await aMoment();
    expect(sidebar()).toBe("expanded");
    await toggle();
    await panel(false);
    await aMoment();
    expect(sidebar()).toBe("collapsed");
  });

  it("stays closed when it was closed before", async () => {
    await using _ = await onDrawing(1440);
    await toggle();
    await expect.poll(sidebar).toBe("collapsed");
    await panel(true);
    await panel(false);
    await aMoment();
    expect(sidebar()).toBe("collapsed");
  });
});

describe("the command window", () => {
  const find = async (words: string) => {
    await userEvent.keyboard("{ControlOrMeta>}k{/ControlOrMeta}");
    const field = page.getByRole("dialog").getByRole("combobox");
    await expect.element(field).toHaveFocus();
    await userEvent.keyboard(words);
  };

  it("finds a workflow and opens it", async () => {
    await using screen = await wholeApp(addressOf.chat("plain"), given);
    await expect.element(page.getByRole("button", { name: "Keyboard", exact: true })).toBeVisible();
    await find("retry");
    await expect.element(page.getByText("Workflows", { exact: true })).toBeVisible();
    const found = page.getByRole("option", { name: /retry/i }).first();
    await expect.element(found).toBeVisible();
    await found.click();
    await expect.poll(() => screen.router.state.location.pathname).toMatch(/^\/work\//);
  });

  it("finds a template and asks what it needs", async () => {
    await using _ = await onDrawing(1440);
    await find("build, then");
    const found = page.getByRole("option", { name: /Build, then review/ });
    await expect.element(found.getByText("Use it", { exact: true })).toBeVisible();
    await found.click();
    await expect.element(page.getByRole("dialog", { name: /^Use “|^Use "/ })).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Show the drawing" })).toBeVisible();
  });
});
