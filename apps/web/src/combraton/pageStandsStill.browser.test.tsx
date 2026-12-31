// What a person cannot scroll stands still, also when the page brings a text into sight by itself. Once it
// moved, the line at the top was gone, and nothing but luck brought it back.
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import type * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import type { ReactNode } from "react";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

// The pages load late, and their first transform takes longer than a test may.
import "../components/ChatView";
import "./pages";
import type { FakeDriver } from "../../test/fakeEnvironment";
import { answerRpc, threadWithHistory } from "../../test/fakeEnvironment";
import { fakeTimers } from "../../test/render";
import { chat, said } from "./askExample";
import { aMoment, liveExample } from "./liveExample";
import { aSecond } from "./oneCommand";
import { aScrollIsHeard, click, readFirst, shown } from "./proposedExample";
import { addressOf, wholeApp } from "./wholeAppExample";

// oxlint-disable-next-line combraton/no-mock-soup-in-tests -- the socket is the only thing replaced, as in the tests of ChatView; the page is the real app's
vi.mock("../../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { fakeDriver }, Layer] = await Promise.all([
    importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
    import("../../test/fakeEnvironment"),
    import("effect/Layer"),
  ]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
});

const isMovedByHand = (overflow: string) => overflow === "auto" || overflow === "scroll";

/** Every box that nobody can scroll, and that stands somewhere else than at its start. */
const slid = () =>
  [document.documentElement, ...document.querySelectorAll<HTMLElement>("body, body *")]
    .filter((box) => {
      const { overflowX, overflowY } = getComputedStyle(box);
      return (
        (box.scrollTop !== 0 && !isMovedByHand(overflowY)) ||
        (box.scrollLeft !== 0 && !isMovedByHand(overflowX))
      );
    })
    .map(({ tagName, className, scrollTop }) => `${tagName} ${className} ${scrollTop}`);

it.each([
  ["drawing", 900],
  ["drawing", 380],
  ["workflow", 900],
  ["workflow", 400],
] as const)(
  "is no longer than the window with a long chat, on the %s, %i high",
  async (at, height) => {
    await using _screen = await liveExample("ask-long").show(
      { page: at, whole: "chat" },
      1152,
      height,
    );
    await expect.element(said(/^Answer 150:/)).toBeInTheDocument();
    await aMoment();
    expect(document.body.scrollHeight).toBe(height);
  },
);

it("moves nothing around the panel that nobody can scroll back", async () => {
  // The window ends before the page does, as with something in it that is too high.
  const around = (shown: ReactNode) => (
    <div className="h-80 overflow-hidden" data-testid="cut">
      {shown}
    </div>
  );
  using _time = fakeTimers();
  const live = liveExample("ask-proposal", () => ({}), { around });
  await using _screen = await live.show({ whole: "chat" }, 1152, 900);
  await shown();
  const cut = page.getByTestId("cut").element();
  expect(cut.scrollHeight).toBeGreaterThan(cut.clientHeight);
  for (let presses = 1; presses < 6; presses += 1) {
    click(1);
    expect(slid()).toEqual([]);
    await aScrollIsHeard();
    aSecond();
  }
  // It led on all the same.
  expect(chat.element().scrollTop).toBeGreaterThan(400);
});

it("keeps the line at the top in the whole app, whatever moves the page", async () => {
  const { showProposal } = callsOf("ask-proposal");
  using _answer = answerRpc("combraton.showProposal", (input: Parameters<typeof showProposal>[0]) =>
    Effect.promise(() => showProposal(input)),
  );
  await using _screen = await wholeApp(`${addressOf.work("ask-proposal")}?whole=chat`, {
    threads: [threadWithHistory("ask-proposal", 20)],
    works: ["ask-proposal"],
  });
  await shown();
  await aMoment();
  click(1);
  await expect.element(readFirst).toBeInTheDocument();
  await aMoment();
  expect(slid()).toEqual([]);
  // Such as the browser itself, for what gets the keyboard.
  const room = document.querySelector<HTMLElement>("[data-slot=sidebar-inset]")!;
  room.scrollTop = 100;
  expect(room.scrollTop).toBe(0);
  await expect.element(page.getByText("Templates", { exact: true })).toBeInViewport();
});
