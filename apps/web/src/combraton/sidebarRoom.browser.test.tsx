// The sidebar folds while a panel leaves too little of the drawing.
import type * as Context from "effect/Context";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

// The pages load late, and their first transform takes longer than a test may.
import "../components/ChatView";
import "./pages";
import type { FakeDriver } from "../../test/fakeEnvironment";
import { threadWithHistory } from "../../test/fakeEnvironment";
import { aMoment, rememberPanel } from "./liveExample";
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

// Shows the panel beside the drawing, or hides it.
async function panel(isOpen: boolean) {
  const name = isOpen ? "Show the whole workflow" : "Hide this panel";
  await page.getByRole("button", { name }).click();
  const found = expect.element(page.getByRole("complementary"));
  await (isOpen ? found.toBeVisible() : found.not.toBeInTheDocument());
}

/** The app at a drawing that stands alone, until the test shows the panel. */
async function onDrawing(width: number) {
  localStorage.removeItem("chat_thread_sidebar_open");
  const hidden = rememberPanel("hidden");
  const screen = await wholeApp(addressOf.work("done"), { ...given, width });
  await expect.element(drawing()).toBeVisible();
  await expect.poll(sidebar).toBe("expanded");
  return {
    [Symbol.asyncDispose]: async () => {
      hidden[Symbol.dispose]();
      await screen[Symbol.asyncDispose]();
    },
  };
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

  it("stays on the next drawing too once the person opened it beside a panel", async () => {
    await using _ = await onDrawing(1440);
    await panel(true);
    await expect.poll(sidebar).toBe("collapsed");
    await toggle();
    await expect.poll(sidebar).toBe("expanded");
    // Between two drawings there is no panel for a moment.
    await panel(false);
    await panel(true);
    await aMoment();
    expect(sidebar()).toBe("expanded");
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
