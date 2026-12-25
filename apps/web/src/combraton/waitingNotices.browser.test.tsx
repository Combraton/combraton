// The app's small messages about a workflow, in the whole app, on another page than that of the work.
import type { DEFAULT_CLIENT_SETTINGS } from "@combraton-base/contracts/settings";
import type { WorkRow } from "@combraton/drawing/views";
import type * as Context from "effect/Context";
import { describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

// Both pages load late, and their first transform takes longer than a test may.
import "../components/ChatView";
import "./pages";
import type { FakeDriver } from "../../test/fakeEnvironment";
import { ENVIRONMENT_ID, threadWithHistory } from "../../test/fakeEnvironment";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { aMoment } from "./liveExample";
import { startWaitingNotices } from "./waitingNotices";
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

type Settings = Partial<typeof DEFAULT_CLIENT_SETTINGS>;

const atWork = {
  state: "running",
  pausedRunIds: [],
  updatedAt: "2026-12-24T10:00:00.000Z",
} as const;
const paused = { state: "paused", pausedRunIds: ["signed-out-run-1"] } as const;

/** The app on a chat, with the messages started, while each of these works shows `row` in the list. */
async function onAnotherPage(
  works: string | readonly string[],
  row: Partial<WorkRow>,
  settings: Settings = {},
) {
  const screen = await wholeApp(addressOf.chat("plain"), {
    threads: [threadWithHistory("plain", 2)],
    works: [works].flat(),
    title: "Retry messages",
    row,
    settings,
  });
  const stop = startWaitingNotices(appAtomRegistry, screen.router);
  await expect.element(screen.getByText("Retry messages").first()).toBeVisible();
  const close = screen[Symbol.asyncDispose].bind(screen);
  return Object.assign(screen, {
    [Symbol.asyncDispose]: async () => {
      stop();
      await close();
    },
  });
}

// A message stands beside the app, not in it.
const says = (words: string | RegExp) => page.getByText(words, { exact: true });
const openIt = page.getByRole("button", { name: "Open it" });
const stopped = says("“Retry messages” stopped and waits for you.");

/** Another window is in front, until `back`. */
function lookAway() {
  document.hasFocus = () => false;
  const end = () => void Reflect.deleteProperty(document, "hasFocus");
  const back = () => {
    end();
    window.dispatchEvent(new Event("focus"));
  };
  return { back, [Symbol.dispose]: end };
}

describe("a small message", () => {
  it("says that a run stopped by itself, and leads to the step where it stands", async () => {
    await using screen = await onAnotherPage("signed-out", atWork);
    await screen.changeRows(paused);
    await expect.element(stopped).toBeVisible();
    await openIt.click();
    await expect.element(stopped).not.toBeInTheDocument();
    expect(screen.router.state.location.href).toBe(
      `${addressOf.work("signed-out")}?run=signed-out-run-1`,
    );
  });

  it("says that a drawing failed, and leads to why", async () => {
    const drew = { stepId: null, name: "The drawing", chatId: "drew", endedAt: null } as const;
    const chats = [{ ...drew, state: "working" as const }];
    await using screen = await onAnotherPage("could-not-draw", { state: "drawing", chats });
    await screen.changeRows({ state: "couldNotDraw", chats: [{ ...drew, state: "failed" }] });
    const message = says("“Retry messages” could not be drawn.");
    await expect.element(message).toBeVisible();
    await openIt.click();
    await expect.element(screen.getByText(/gave no answer for 10 minutes/).first()).toBeVisible();
  });

  it("waits until the person is back, where the system shows none", async () => {
    await using screen = await onAnotherPage("signed-out", atWork);
    using away = lookAway();
    await screen.changeRows(paused);
    await aMoment();
    await expect.element(stopped).not.toBeInTheDocument();
    away.back();
    await expect.element(stopped).toBeVisible();
  });

  it("is up alone, and the next one comes when it has gone", async () => {
    await using screen = await onAnotherPage(["signed-out", "sent-back", "draft"], atWork);
    await screen.changeRows(paused, ({ workId }) => workId);
    const up = says(/ stopped and waits for you\.$/);
    const text = () => up.elements().map((one) => one.textContent);
    const names: (string | null)[] = [];
    for (const _ of [1, 2, 3]) {
      await expect.poll(() => text().filter((one) => !names.includes(one))).toHaveLength(1);
      // The one before is gone, and none stands behind this one.
      await expect.poll(text).toHaveLength(1);
      names.push(...text());
      await page.getByRole("button", { name: "Dismiss notification" }).click();
    }
    await expect.element(up).not.toBeInTheDocument();
  });

  it("is one for more than three that came while the person was away", async () => {
    const works = ["signed-out", "sent-back", "draft", "could-not-draw"];
    await using screen = await onAnotherPage(works, atWork);
    using away = lookAway();
    await screen.changeRows(paused);
    await aMoment();
    away.back();
    await expect.element(says("4 workflows stopped and wait for you.")).toBeVisible();
    await expect.element(page.getByText(/ and 1 more$/)).toBeVisible();
    await expect.element(stopped).not.toBeInTheDocument();
  });

  it("comes again after the page of an error took it away", async () => {
    await using screen = await onAnotherPage("signed-out", atWork);
    await screen.changeRows(paused);
    await expect.element(stopped).toBeVisible();
    const { options } = screen.router.routeTree;
    const whole = options.component;
    options.component = () => {
      throw new Error("Broken for this test");
    };
    await screen.router.invalidate();
    await expect.element(says("Something went wrong.")).toBeVisible();
    await expect.element(stopped).not.toBeInTheDocument();
    options.component = whole;
    await page.getByRole("button", { name: "Try again" }).click();
    await expect.element(stopped).toBeVisible();
  });

  it("goes when another window has shown the work", async () => {
    await using screen = await onAnotherPage("signed-out", atWork);
    await screen.changeRows(paused);
    await expect.element(stopped).toBeVisible();
    const other = new BroadcastChannel("combraton:opened-work");
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- BroadcastChannel is scoped to the origin
    other.postMessage({ environmentId: ENVIRONMENT_ID, workId: "signed-out", ...atWork });
    other.close();
    await expect.element(stopped).not.toBeInTheDocument();
  });

  it("does not come to a person who turned it off", async () => {
    const off = { inAppNotificationsEnabled: false };
    await using screen = await onAnotherPage("signed-out", atWork, off);
    await screen.changeRows(paused);
    await aMoment();
    await expect.element(stopped).not.toBeInTheDocument();
  });
});
