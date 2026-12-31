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
import { addressOf, wholeApp } from "./wholeAppExample";

// oxlint-disable-next-line combraton/no-mock-soup-in-tests -- the socket is the only thing replaced, as in the tests of ChatView; the messages are the real app's
vi.mock("../../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { fakeDriver }, Layer] = await Promise.all([
    importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
    import("../../test/fakeEnvironment"),
    import("effect/Layer"),
  ]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
});

/** The chat after so many answers, each of which came later than the one before. */
function chatAfter(name: string, answers: number): FakeThread {
  const chat = threadWithHistory(name, answers);
  const runs = chat.runs.map((run, index) => ({
    ...run,
    completedAt: DateTime.makeUnsafe(`2026-03-17T20:0${index}:00.000Z`),
  }));
  return { ...chat, id: ThreadId.make(name), title: "Retry messages", runs };
}

/** The app on this tab of a workflow whose chat is `name`, with its messages started. */
async function onTab(tab: "chat" | "plan", name: string) {
  const screen = await wholeApp(`${addressOf.work("ask-answers")}?whole=${tab}`, {
    threads: [chatAfter(name, 1)],
    works: ["ask-answers"],
    row: { heldChatIds: [name] },
  });
  const stop = startThreadNotifications(appAtomRegistry, screen.router);
  await expect.element(page.getByRole("tab", { name: "Chat", exact: true })).toBeVisible();
  let answers = 1;
  const close = screen[Symbol.asyncDispose].bind(screen);
  return Object.assign(screen, {
    /** Its agent has answered once more. */
    answered: () => {
      answers += 1;
      installFakeEnvironment([chatAfter(name, answers)], { acceptCommands: true });
    },
    [Symbol.asyncDispose]: async () => {
      stop();
      await close();
    },
  });
}

const completed = page.getByText("Chat completed", { exact: true });
const openTab = (name: string) => page.getByRole("tab", { name, exact: true }).click();

it("does not cover the chat of a workflow that is on the screen, and stays on another tab", async () => {
  await using screen = await onTab("chat", "ask-answers");
  screen.answered();
  await aMoment();
  await expect.element(completed).not.toBeInTheDocument();

  await openTab("Plan");
  await expect.element(page.getByRole("tabpanel", { name: "Plan" })).toBeVisible();
  screen.answered();
  await expect.element(completed).toBeVisible();
  // Whoever opens the chat now has seen it.
  await openTab("Chat");
  await expect.element(completed).not.toBeInTheDocument();
});

it("leads to the workflow and its chat, not to a page of the chat", async () => {
  await using screen = await onTab("plan", "workflow-chat:3");
  screen.answered();
  await expect.element(completed).toBeVisible();
  await page.getByRole("button", { name: "Open chat", exact: true }).click();
  await expect
    .poll(() => screen.router.state.location.pathname)
    .toBe(addressOf.work("ask-answers"));
  await expect
    .poll(() => screen.router.state.location.search)
    .toEqual({ page: "workflow", whole: "chat" });
});
