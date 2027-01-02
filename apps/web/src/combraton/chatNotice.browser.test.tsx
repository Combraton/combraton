// The app's message that a chat is completed, when that chat is the one of a whole workflow.
import { ThreadId } from "@combraton-base/contracts";
import type * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

// Both pages load late, and their first transform takes longer than a test may.
import "../components/ChatView";
import "./pages";
import type { FakeDriver } from "../../test/fakeEnvironment";
import {
  type FakeThread,
  installFakeEnvironment,
  threadWithHistory,
} from "../../test/fakeEnvironment";
import { startThreadNotifications } from "../components/ThreadNotificationCoordinator";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { aMoment } from "./liveExample";
import { addressOf, answersOverAt, wholeApp } from "./wholeAppExample";

// oxlint-disable-next-line combraton/no-mock-soup-in-tests -- the socket is the only thing replaced, as in the tests of ChatView; the messages are the real app's
vi.mock("../../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { fakeDriver }, Layer] = await Promise.all([
    importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
    import("../../test/fakeEnvironment"),
    import("effect/Layer"),
  ]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
});

const ofWorkflow = "The chat of the workflow";
const another = "Another chat";

const chatAfter = (name: string, title: string, answers: number): FakeThread => ({
  ...threadWithHistory(name, answers),
  id: ThreadId.make(name),
  title,
});

// When the newest answers were over. One clock for all tests, since the app stays connected between them.
let minute = 0;

/** The app on this tab of a workflow whose chat is `name`, with its messages started, and other chats. */
async function onTab(tab: "chat" | "plan", name: string, others: readonly string[] = []) {
  let answers = 1;
  const chats = () => [
    chatAfter(name, ofWorkflow, answers),
    ...others.map((title) => chatAfter(title, title, answers)),
  ];
  const times = await answersOverAt(() => DateTime.makeUnsafe(`2026-03-17T20:0${minute}:00.000Z`));
  const screen = await wholeApp(`${addressOf.work("ask-answers")}?whole=${tab}`, {
    threads: chats(),
    works: ["ask-answers"],
    row: { heldChatIds: [name] },
  });
  // The app speaks in the page only while its window has the keyboard, which a test never gets.
  const focus = vi.spyOn(document, "hasFocus").mockReturnValue(true);
  const stop = startThreadNotifications(appAtomRegistry, screen.router);
  await expect.element(page.getByRole("tab", { name: "Chat", exact: true })).toBeVisible();
  // What the app hears first of a chat is old, and no message.
  await aMoment();
  const close = screen[Symbol.asyncDispose].bind(screen);
  return Object.assign(screen, {
    /** The agent of each chat has answered once more. */
    answered: () => {
      answers += 1;
      minute += 1;
      installFakeEnvironment(chats(), { acceptCommands: true });
    },
    [Symbol.asyncDispose]: async () => {
      stop();
      focus.mockRestore();
      await close();
      times[Symbol.dispose]();
    },
  });
}

const notes = page.getByRole("region", { name: "Notifications" });
const noteOf = (chat: string) => notes.getByText(chat, { exact: true });
const openTab = (name: string) => page.getByRole("tab", { name, exact: true }).click();

it("does not cover the chat of a workflow that is on the screen, and stays on another tab", async () => {
  await using screen = await onTab("chat", "ask-answers", [another]);
  screen.answered();
  // That one is told after the other, so nothing is still on its way.
  await expect.element(noteOf(another)).toBeInTheDocument();
  expect(noteOf(ofWorkflow).elements()).toHaveLength(0);

  // That note slides over the tabs, and stays as long as the mouse is on it.
  await notes.getByRole("button", { name: "Dismiss notification" }).click();
  await expect.element(noteOf(another)).not.toBeInTheDocument();
  await openTab("Plan");
  await expect.element(page.getByRole("tabpanel", { name: "Plan" })).toBeVisible();
  screen.answered();
  await expect.element(noteOf(ofWorkflow)).toBeInTheDocument();
  // Whoever opens the chat now has seen it. By itself a note goes only after five seconds.
  await openTab("Chat");
  await expect.poll(() => noteOf(ofWorkflow).elements(), { timeout: 2500 }).toHaveLength(0);
});

it("leads to the workflow and its chat, not to a page of the chat", async () => {
  await using screen = await onTab("plan", "workflow-chat:3");
  screen.answered();
  await expect.element(noteOf(ofWorkflow)).toBeInTheDocument();
  // As it stands in the code. A person reads "Open chat".
  await notes.getByRole("button", { name: "Open thread", exact: true }).click();
  await expect
    .poll(() => screen.router.state.location.pathname)
    .toBe(addressOf.work("ask-answers"));
  await expect
    .poll(() => screen.router.state.location.search)
    .toEqual({ page: "workflow", whole: "chat" });
});
