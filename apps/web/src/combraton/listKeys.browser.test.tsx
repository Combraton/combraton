// Who gets a key while "Needs you" is open beside a chat: the list, the chat or the whole app.
import type * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import { MessageId, NodeId, RuntimeRequestId, TurnItemId } from "@combraton-base/contracts";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

// The page loads late, and its first transform takes longer than a test may.
import "../components/ChatView";
import {
  dispatchedCommands,
  type FakeDriver,
  type FakeThread,
  threadWithHistory,
} from "../../test/fakeEnvironment";
import { aMoment } from "./liveExample";
import { addressOf, chatThatGoesOn, wholeApp } from "./wholeAppExample";

// oxlint-disable-next-line combraton/no-mock-soup-in-tests -- the socket is the only thing replaced, as in the tests of ChatView; the keys go through the real app
vi.mock("../../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { fakeDriver }, Layer] = await Promise.all([
    importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
    import("../../test/fakeEnvironment"),
    import("effect/Layer"),
  ]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
});

type App = Awaited<ReturnType<typeof wholeApp>>;

const atWork = (chat: FakeThread): FakeThread => ({
  ...chat,
  runs: chat.runs.map((run, at) =>
    at === chat.runs.length - 1 ? { ...run, status: "running", completedAt: null } : run,
  ),
});
// Each test has a chat of its own, because the app remembers what it has read of a chat.
let count = 0;
const working = () => atWork(threadWithHistory(`chat-${(count += 1)}`, 14));
// The chat of a step that works: its question has our card and not that of the app.
const ofStep = () => atWork(threadWithHistory("permission-chat-build", 14));

// The agent goes on, with `more` messages.
const withMore = (chat: FakeThread, more: number): FakeThread => ({
  ...chat,
  items: [
    ...chat.items,
    ...Array.from({ length: more }, (_, at) => ({
      ...chat.items.at(-1)!,
      id: TurnItemId.make(`more-${at}`),
      messageId: MessageId.make(`more-${at}`),
      ordinal: 1000 + at,
      text: `More ${at}. ${"Words that come while the person reads. ".repeat(20)}`,
    })),
  ] as FakeThread["items"],
});

const requestId = RuntimeRequestId.make("of-the-chat");
const nodeId = NodeId.make("node");
// The agent of this chat asks as well, on its own card above the message box.
const asking = (chat = working()): FakeThread => ({
  ...chat,
  items: [
    ...chat.items,
    {
      ...chat.items.at(-1)!,
      id: TurnItemId.make("asks"),
      ordinal: 1000,
      status: "running",
      completedAt: null,
      nodeId,
      type: "user_input_request",
      requestId,
      questions: [
        {
          id: "bird",
          header: "Bird",
          question: "Which owl do you mean?",
          multiSelect: false,
          options: [{ label: "Barn owl" }, { label: "Snowy owl" }],
        },
      ],
    } as unknown as FakeThread["items"][number],
  ],
  runtimeRequests: [
    {
      id: requestId,
      nodeId,
      providerTurnId: null,
      nativeRequestRef: null,
      kind: "user_input",
      status: "pending",
      responseCapability: { type: "message" },
      createdAt: DateTime.makeUnsafe("2026-03-17T19:12:28.000Z"),
      resolvedAt: null,
    } as unknown as NonNullable<FakeThread["runtimeRequests"]>[number],
  ],
});

const list = (screen: App) =>
  screen.getByRole("complementary").filter({ hasText: "Everything waiting" });
const needsYou = (screen: App) => screen.getByRole("button", { name: /^Needs you/ });
const messageBox = (screen: App) => screen.getByTestId("composer-editor");
// That the person looks at the chat is told to the server too.
const kinds = () =>
  dispatchedCommands().flatMap(({ type }) => (type === "thread.visit" ? [] : [type]));

async function withList(chat: FakeThread) {
  const screen = await wholeApp(addressOf.chat(chat.id), {
    threads: [chat],
    works: ["permission"],
  });
  await needsYou(screen).click();
  await expect.element(list(screen)).toBeVisible();
  // The first request has the keyboard.
  await expect.poll(() => document.activeElement?.hasAttribute("data-request")).toBe(true);
  return screen;
}
// A click on words of the chat, as somebody does who reads there.
const readChat = (screen: App) => screen.getByText(/: question 13$/).click();

/** Waits until the chat stands still. On a slow machine a smooth scroll goes on for longer than a moment. */
async function atRest(chat: HTMLElement) {
  let place = Number.NaN;
  while (place !== chat.scrollTop) {
    place = chat.scrollTop;
    await aMoment();
    await aMoment();
  }
}

/** Where the line stands that the person reads: the first one well inside the chat. */
function readLine(chat: HTMLElement) {
  const { top } = chat.getBoundingClientRect();
  const placeOf = (line: Element) => line.getBoundingClientRect().top;
  const line = [...chat.querySelectorAll("p")].find((one) => placeOf(one) > top + 100);
  if (!line) throw new Error("There is no line to read.");
  return () => (line.isConnected ? placeOf(line) : Number.NaN);
}

describe("outside the list, as if it were closed", () => {
  it("Page Up keeps the place of reading while the agent goes on", async () => {
    using agent = await chatThatGoesOn();
    const plain = working();
    await using screen = await withList(plain);
    await expect.element(screen.getByText(/: question 13$/)).toBeInViewport();
    await readChat(screen);
    const chat = document.querySelector<HTMLElement>(".messages-timeline-scroll")!;
    const atEnd = chat.scrollTop;
    await userEvent.keyboard("{PageUp}");
    await expect.poll(() => chat.scrollTop).toBeLessThan(atEnd - 200);
    await atRest(chat);
    const lineAt = readLine(chat);
    const place = lineAt();
    const height = chat.scrollHeight;
    await agent.goOn(withMore(plain, 4));
    await expect.poll(() => chat.scrollHeight).toBeGreaterThan(height + 200);
    await atRest(chat);
    expect(Math.abs(lineAt() - place)).toBeLessThan(5);
  });

  it("the key of the right panel opens and closes it", async () => {
    await using screen = await withList(working());
    const mod = navigator.platform.startsWith("Mac") ? "Meta" : "Control";
    const press = () => userEvent.keyboard(`{${mod}>}{Alt>}b{/Alt}{/${mod}}`);
    await press();
    await expect.element(screen.getByText("Open a surface")).toBeVisible();
    await press();
    await expect.element(screen.getByText("Open a surface")).not.toBeInTheDocument();
    await expect.element(list(screen)).toBeVisible();
  });

  it("a letter goes to the message box", async () => {
    await using screen = await withList(working());
    await readChat(screen);
    await userEvent.keyboard("owl");
    await expect.element(messageBox(screen)).toHaveTextContent("owl");
  });

  it.each([
    ["a chat", working],
    ["the chat of a step", ofStep],
  ])("a number answers only the card of %s", async (_name, chat) => {
    await using screen = await withList(asking(chat()));
    await expect.element(screen.getByText("Which owl do you mean?")).toBeVisible();
    await readChat(screen);
    await userEvent.keyboard("2");
    await expect.poll(kinds).toEqual(["runtime-request.respond"]);
    expect(screen.sent).toEqual([]);
    await expect.element(messageBox(screen)).toHaveTextContent("");
  });
});

describe("inside the list, its own", () => {
  it("a number answers only there, and none reaches the chat", async () => {
    await using screen = await withList(asking());
    await expect.element(screen.getByText("Which owl do you mean?")).toBeVisible();
    // The list itself answers to no number.
    await list(screen).getByText("Everything waiting for you, in all projects.").click();
    const request = document.querySelector<HTMLElement>("aside [data-request]")!;
    request.closest<HTMLElement>("[data-answers]")!.focus();
    await userEvent.keyboard("1");
    await aMoment();
    expect([screen.sent, kinds()]).toEqual([[], []]);
    request.focus();
    await userEvent.keyboard("1");
    await expect.poll(() => screen.sent.length).toBe(1);
    await aMoment();
    expect(kinds()).toEqual([]);
    await expect.element(messageBox(screen)).toHaveTextContent("");
  });

  it("a letter goes nowhere else", async () => {
    await using screen = await withList(working());
    await userEvent.keyboard("owl");
    await aMoment();
    await expect.element(messageBox(screen)).toHaveTextContent("");
  });

  it("the keyboard stays when the person comes back to the window", async () => {
    await using screen = await withList(working());
    const had = document.activeElement;
    window.dispatchEvent(new FocusEvent("focus"));
    await aMoment();
    expect(document.activeElement).toBe(had);
    await expect.element(list(screen)).toBeVisible();
  });
});

it("a number answers our card in the chat of a step without the list too", async () => {
  await using screen = await withList(asking(ofStep()));
  await needsYou(screen).click();
  await expect.element(list(screen)).not.toBeInTheDocument();
  const card = screen.getByRole("region", { name: "Which owl do you mean?" });
  (card.element() as HTMLElement).focus();
  await userEvent.keyboard("2");
  await expect.poll(kinds).toEqual(["runtime-request.respond"]);
  await expect.element(messageBox(screen)).toHaveTextContent("");
});

it("Escape closes a menu first, then the list, and stops the agent only after that", async () => {
  await using screen = await withList(working());
  await messageBox(screen).click();
  await userEvent.keyboard("/");
  const menu = page.getByRole("listbox");
  await expect.element(menu).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(menu).not.toBeInTheDocument();
  await expect.element(list(screen)).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(list(screen)).not.toBeInTheDocument();
  await aMoment();
  expect(kinds()).toEqual([]);
  await userEvent.keyboard("{Backspace}{Escape}");
  await expect.poll(kinds).toEqual(["thread.stop"]);
});
