// Our keys and the two small buttons of the top line, in the whole app.
import type * as Context from "effect/Context";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

// The pages load late, and their first transform takes longer than a test may.
import "../components/ChatView";
import "./pages";
import type { FakeDriver } from "../../test/fakeEnvironment";
import { threadWithHistory } from "../../test/fakeEnvironment";
import { setAppearanceMode } from "../hooks/useTheme";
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
const drawing = () => page.getByRole("group", { name: "The drawing" });
const title = (name: string) => page.getByRole("heading", { level: 1, name, exact: true });
const isDark = () => document.documentElement.classList.contains("dark");
const search = () => page.getByRole("combobox", { name: "Search chats" });
const box = () => page.getByRole("textbox", { name: /message/i });

async function onDrawing(more: object = {}) {
  const screen = await wholeApp(addressOf.work("permission"), { ...given, ...more });
  await expect.element(drawing()).toBeVisible();
  await aMoment();
  return screen;
}

describe("a key on our own pages", () => {
  it("goes to what needs the person, the memory, the templates and a new chat", async () => {
    await using screen = await onDrawing();
    const list = page.getByRole("complementary").filter({ hasText: "Everything waiting" });
    await userEvent.keyboard("n");
    await expect.element(list).toBeVisible();
    await userEvent.keyboard("n");
    await expect.element(list).not.toBeInTheDocument();
    await userEvent.keyboard("m");
    await expect.element(title("Memory")).toBeVisible();
    await userEvent.keyboard("t");
    await expect.element(title("Templates")).toBeVisible();
    await userEvent.keyboard("o");
    await expect.element(title("Templates")).not.toBeInTheDocument();
    expect(at(screen)).toMatch(/^\/(draft|$)/);
  });

  it("goes to the search of the sidebar and to the two pages of projects", async () => {
    await using screen = await onDrawing();
    await userEvent.keyboard("/");
    await expect.element(search()).toHaveFocus();
    await expect.element(search()).toHaveValue("");
    await userEvent.keyboard("{Escape}");
    (document.activeElement as HTMLElement).blur();
    await userEvent.keyboard("{ControlOrMeta>}b{/ControlOrMeta}");
    await aMoment();
    await userEvent.keyboard("p");
    await expect.element(title("render")).toBeVisible();
    expect(at(screen)).toBe(addressOf.project("work"));
    await userEvent.keyboard("p");
    await userEvent.keyboard("g");
    await expect.element(title("All projects")).toBeVisible();
    expect(at(screen)).toBe("/projects");
    await userEvent.keyboard("{Escape}{Escape}");
    await expect.element(drawing()).toBeVisible();
  });

  it("goes to the search also where the sidebar lies over the page", async () => {
    await using _ = await onDrawing({ width: 700 });
    await userEvent.keyboard("/");
    await expect.element(search()).toHaveFocus();
    await aMoment();
    await aMoment();
    await userEvent.keyboard("re");
    await expect.element(search()).toHaveValue("re");
  });

  it("makes it dark and light again, as the button does", async () => {
    setAppearanceMode("light");
    await using _ = await onDrawing();
    expect(isDark()).toBe(false);
    await userEvent.keyboard("d");
    await expect.poll(isDark).toBe(true);
    await page.getByRole("button", { name: "Light theme" }).click();
    await expect.poll(isDark).toBe(false);
    await expect.element(page.getByRole("button", { name: "Dark theme" })).toBeVisible();
  });
});

describe("the two small buttons", () => {
  it("stand beside the app's own above a chat, where letters go into the message box", async () => {
    await using screen = await wholeApp(addressOf.chat("plain"), given);
    const keyboard = page.getByRole("button", { name: "Keyboard", exact: true });
    await expect.element(keyboard).toBeVisible();
    const links = keyboard.element().closest("nav")!.getBoundingClientRect();
    const appButtons = [
      ...document.querySelectorAll("[data-right-panel-controls] button, header button"),
    ]
      .filter((one) => !keyboard.element().closest("nav")!.contains(one))
      .filter((one) => one.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
      .map((one) => one.getBoundingClientRect())
      .filter(({ width, right }) => width > 0 && right > links.right);
    for (const { left } of appButtons) expect(left).toBeGreaterThanOrEqual(links.right - 1);
    await keyboard.click();
    const list = page.getByRole("dialog", { name: "Keyboard" });
    await expect.element(list).toBeVisible();
    await userEvent.keyboard("m");
    await aMoment();
    await userEvent.keyboard("{Escape}");
    await expect.element(list).not.toBeInTheDocument();
    await expect.element(box()).toHaveTextContent("");
    // The button has the keyboard again, and a letter on a button goes nowhere.
    (document.activeElement as HTMLElement).blur();
    await userEvent.keyboard("m?");
    await expect.element(box()).toHaveTextContent("m?");
    expect(at(screen)).toBe(addressOf.chat("plain"));
  });

  it("are left out on a phone", async () => {
    await using _ = await onDrawing({ width: 360 });
    await expect
      .element(page.getByRole("button", { name: "Keyboard", exact: true }))
      .not.toBeInTheDocument();
  });
});
