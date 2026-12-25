// A chat page beside "Needs you", and the message box of a step's chat, in the whole app.
import type * as Context from "effect/Context";
import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

// Both pages load late, and their first transform takes longer than a test may.
import "../components/ChatView";
import "./pages";
import type { FakeDriver } from "../../test/fakeEnvironment";
import { threadWithHistory } from "../../test/fakeEnvironment";
import { aMoment } from "./liveExample";
import { addressOf, wholeApp } from "./wholeAppExample";

// oxlint-disable-next-line combraton/no-mock-soup-in-tests -- the socket is the only thing replaced, as in the tests of ChatView; places are measured in the real app
vi.mock("../../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { fakeDriver }, Layer] = await Promise.all([
    importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
    import("../../test/fakeEnvironment"),
    import("effect/Layer"),
  ]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
});

type App = Awaited<ReturnType<typeof wholeApp>>;

const ofStep = { ...threadWithHistory("permission-chat-build", 12), title: "Build it" };
const plain = threadWithHistory("plain", 12);
const given = { threads: [ofStep, plain], works: ["permission"] };

const needsYou = (screen: App) => screen.getByRole("button", { name: /^Needs you/ });
const list = (screen: App) =>
  screen.getByRole("complementary").filter({ hasText: "Everything waiting" });
const boxOf = (one: Element) => one.getBoundingClientRect();
function largeLetters(size: string): Disposable {
  const { style } = document.documentElement;
  style.setProperty("font-size", size, "important");
  return { [Symbol.dispose]: () => void style.removeProperty("font-size") };
}
const pane = () => document.querySelector("[data-chat-workspace-drop-target]")!;

describe("Needs you", () => {
  it.each([
    // Beside the chat while there is room, as beside a drawing.
    { width: 1440, wide: 440, beside: true },
    { width: 1184, wide: 440, beside: true },
    { width: 1024, wide: 440, beside: false },
    { width: 360, wide: 360, beside: false },
  ])("is $wide px wide at $width px, beside the chat: $beside", async (at) => {
    await using screen = await wholeApp(addressOf.chat("plain"), { ...given, width: at.width });
    await expect.element(needsYou(screen)).toHaveTextContent("Needs you1");
    const before = boxOf(pane());
    await needsYou(screen).click();
    await expect.element(list(screen)).toBeVisible();
    const panel = boxOf(list(screen).element());
    expect([panel.width, panel.right]).toEqual([at.wide, at.width]);
    const { left, right } = boxOf(pane());
    expect([left, right]).toEqual([before.left, at.beside ? panel.left : before.right]);
    const box = boxOf(screen.getByTestId("composer-editor").element());
    if (at.beside) expect(box.right).toBeLessThanOrEqual(panel.left);
    await needsYou(screen).click();
    await vi.waitFor(() => expect(boxOf(pane()).right).toBe(before.right));
  });

  it.each([
    { width: 1440, letters: "200%", list: 880 },
    { width: 1184, letters: "150%", list: 660 },
  ])("lies over the chat at $width px with letters of $letters", async (at) => {
    using _ = largeLetters(at.letters);
    await using screen = await wholeApp(addressOf.chat("plain"), { ...given, width: at.width });
    await expect.element(needsYou(screen)).toHaveTextContent("Needs you1");
    const surface = document.querySelector("[data-chat-composer-surface]")!;
    const before = [boxOf(pane()).right, boxOf(surface).width];
    await needsYou(screen).click();
    await expect.element(list(screen)).toBeVisible();
    await aMoment();
    expect(boxOf(list(screen).element()).width).toBe(at.list);
    expect([boxOf(pane()).right, boxOf(surface).width]).toEqual(before);
  });

  it("says over a normal chat too that nothing needs the person", async () => {
    await using screen = await wholeApp(addressOf.chat("plain"), { threads: [plain] });
    await expect.element(needsYou(screen)).toHaveTextContent("Needs you0");
    await needsYou(screen).click();
    await expect.element(screen.getByText("Nothing needs you")).toBeVisible();
    await expect.element(screen.getByText(/their questions show up here/)).toBeVisible();
  });

  it.each([
    { width: 1440, beside: true },
    { width: 1184, beside: true },
    { width: 1024, beside: false },
  ])("is as wide on a drawing at $width px, beside it: $beside", async ({ width, beside }) => {
    await using screen = await wholeApp(addressOf.chat(ofStep.id), { ...given, width });
    await screen.getByRole("button", { name: "Drawing", exact: true }).click();
    await needsYou(screen).click();
    await expect.element(list(screen)).toBeVisible();
    const panel = boxOf(list(screen).element());
    expect([panel.width, panel.right]).toEqual([440, width]);
    const drawing = [...document.querySelectorAll("main")].at(-1)!;
    expect(boxOf(drawing).right).toBe(beside ? panel.left : width);
  });

  it("leaves the chat as it is: the same page, words, place of the cursor and of reading", async () => {
    await using screen = await wholeApp(addressOf.chat("plain"), given);
    const box = screen.getByTestId("composer-editor");
    await box.click();
    await userEvent.keyboard("Add an ow{ArrowLeft}");
    const parts = [box.element(), pane()];
    const last = screen.getByText("plain: question 11");
    await expect.element(last).toBeInViewport();
    await needsYou(screen).click();
    await expect.element(list(screen)).toBeVisible();
    await expect.element(last).toBeInViewport();
    // Upstream's card with the computer and the folder makes room.
    await expect.element(screen.getByText("Local checkout")).not.toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await expect.element(list(screen)).not.toBeInTheDocument();
    await expect.element(screen.getByText("Local checkout")).toBeVisible();
    await expect.element(last).toBeInViewport();
    expect([box.element(), pane()]).toEqual(parts);
    (box.element() as HTMLElement).focus();
    await userEvent.keyboard("l");
    await expect.element(box).toHaveTextContent("Add an olw");
  });
});

const atWork = {
  ...ofStep,
  runs: ofStep.runs.map((run, at) =>
    at === ofStep.runs.length - 1 ? { ...run, status: "running" as const, completedAt: null } : run,
  ),
};

describe("the message box", () => {
  const choice = (screen: App) => screen.getByRole("button", { name: "Workflow", exact: true });

  it.each([
    { width: 1440, words: true },
    { width: 1184, words: false },
  ])("leaves the model its room beside the list at $width px", async ({ width, words }) => {
    await using screen = await wholeApp(addressOf.chat("plain"), { ...given, width });
    await needsYou(screen).click();
    await expect.element(list(screen)).toBeVisible();
    const label = choice(screen).element().querySelector("span")!;
    await vi.waitFor(() => expect(boxOf(label).width > 1).toBe(words));
  });

  it.each([
    ["names the agent of a step at rest", ofStep, "Write to Codex", {}],
    ["says that words reach the agent at work", atWork, "Steer Codex", {}],
    // Send then keeps the message until the agent is done.
    ["does not say so where they wait", atWork, "Write to Codex", { followUpBehavior: "queue" }],
  ] as const)("%s", async (_name, chat, words, settings) => {
    await using screen = await wholeApp(addressOf.chat(chat.id), {
      ...given,
      threads: [chat],
      settings,
    });
    await expect.element(screen.getByText(words, { exact: true })).toBeVisible();
    await expect.element(choice(screen)).not.toBeInTheDocument();
  });

  it("stays as it is in a normal chat", async () => {
    const normal = threadWithHistory("normal", 1);
    const threads = [...given.threads, normal];
    await using screen = await wholeApp(addressOf.chat(normal.id), { ...given, threads });
    await expect.element(choice(screen)).toBeVisible();
    const words = () => document.querySelector("[data-chat-composer-surface]")?.textContent;
    await expect.poll(words).toContain("Ask anything. @ files");
  });
});
