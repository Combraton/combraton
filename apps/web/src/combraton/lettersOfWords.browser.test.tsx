// A letter that belongs to a word is no key of ours: in the chat of a step, and after a field has gone.
import { DEFAULT_RESOLVED_KEYBINDINGS } from "@combraton-base/shared/keybindings";
import type * as Context from "effect/Context";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

// The pages load late, and their first transform takes longer than a test may.
import "../components/ChatView";
import "./pages";
import type { FakeDriver } from "../../test/fakeEnvironment";
import { threadWithHistory } from "../../test/fakeEnvironment";
import { keysFrom } from "./keys";
import { aMoment, liveExample } from "./liveExample";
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

const work = addressOf.work("permission");
const chatOfStep = { ...threadWithHistory("permission-chat-build", 12), title: "Build it" };
const panel = () => page.getByRole("complementary");
const messageBox = () => panel().getByRole("textbox", { name: /message/i });
const lines = () => panel().getByText(/layout no longer jumps/);

async function besideChatOfStep() {
  const screen = await wholeApp(work, { threads: [chatOfStep], works: ["permission"] });
  await expect.element(page.getByRole("group", { name: "The drawing" })).toBeVisible();
  document.querySelector<HTMLElement>("[data-step=build] button")!.click();
  await expect.element(messageBox()).toBeVisible();
  await expect.element(lines().last()).toBeVisible();
  return screen;
}

describe("a letter in the chat of a step", () => {
  it("goes into its message box, after what stands there, and leads nowhere", async () => {
    await using screen = await besideChatOfStep();
    await lines().last().click();
    await userEvent.keyboard("m");
    await expect.element(messageBox()).toHaveFocus();
    await userEvent.keyboard("ap of tests");
    await expect.element(messageBox()).toHaveTextContent("map of tests");
    await lines().last().click();
    await expect.element(messageBox()).not.toHaveFocus();
    await userEvent.keyboard("?/np");
    await expect.element(messageBox()).toHaveTextContent("map of tests?/np");
    expect(screen.router.state.location.pathname).toBe(work);
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  });

  it("is a key again beside the chat", async () => {
    await using _ = await besideChatOfStep();
    await panel().getByRole("heading").first().click();
    await userEvent.keyboard("m");
    await expect
      .element(page.getByRole("heading", { level: 1, name: "Memory", exact: true }))
      .toBeVisible();
  });
});

const field = () => panel().getByRole("textbox", { name: "What should be different?" });

async function answering() {
  const went: string[] = [];
  const go = (name: string) => () => void went.push(name);
  const live = liveExample("question", undefined, {
    host: {
      keys: keysFrom(DEFAULT_RESOLVED_KEYBINDINGS, () => undefined),
      openProject: (_project, name) => went.push(name),
      newChat: go("new chat"),
      look: { isDark: false, change: go("dark") },
    },
  });
  const screen = await live.show({ page: "needsYou" });
  await panel().getByRole("button", { name: "Send it back with a note" }).first().click();
  await expect.element(field()).toHaveFocus();
  await userEvent.keyboard("try it for a ");
  live.change((row) => ({ ...row, requests: [] }));
  await expect.element(field()).not.toBeInTheDocument();
  return Object.assign(screen, { went });
}

// The same key a little later, without waiting for it.
function pressAfter(milliseconds: number, key: string) {
  const event = new KeyboardEvent("keydown", {
    key,
    code: `Key${key.toUpperCase()}`,
    bubbles: true,
  });
  Object.defineProperty(event, "timeStamp", { value: event.timeStamp + milliseconds });
  document.body.dispatchEvent(event);
}

describe("a letter after the field of a word has gone", () => {
  it("does nothing until a second has passed without one", async () => {
    await using screen = await answering();
    await userEvent.keyboard("month p");
    await aMoment();
    expect(screen.went).toEqual([]);
    pressAfter(500, "m");
    pressAfter(1300, "m");
    expect(screen.went).toEqual([]);
    pressAfter(1800, "p");
    expect(screen.went).toEqual([]);
    pressAfter(3000, "p");
    pressAfter(3000, "m");
    await expect.poll(() => screen.went).toEqual(["work", "memory"]);
  });

  it("does what it says at once after a click", async () => {
    await using clicked = await answering();
    await userEvent.keyboard("mo");
    await panel().getByRole("heading").first().click();
    await userEvent.keyboard("m");
    await expect.poll(() => clicked.went).toEqual(["memory"]);
  });

  it.each(["Tab", "Escape"])("does what it says at once after %s", async (key) => {
    await using screen = await answering();
    await userEvent.keyboard(`mo{${key}}p`);
    await expect.poll(() => screen.went).toEqual(["work"]);
  });
});
