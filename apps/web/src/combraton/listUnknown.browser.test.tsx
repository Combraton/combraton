// "Needs you" while nobody knows yet what waits, beside a chat in the whole app and beside a drawing.
import { CallError, type WorkRow } from "@combraton/drawing/views";
import { type Calls, connectionLost } from "@combraton/web";
import { rows } from "@combraton/web/examples/works.ts";
import type * as Context from "effect/Context";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

// The page loads late, and its first transform takes longer than a test may.
import "../components/ChatView";
import type { FakeDriver } from "../../test/fakeEnvironment";
import { ENVIRONMENT_ID, threadWithHistory } from "../../test/fakeEnvironment";
import { callsFor } from "./calls";
import { liveExample } from "./liveExample";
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

// A server that says nothing of the list before the test lets it.
function silentServer() {
  const asked: { says: (rows: readonly WorkRow[]) => void; fails: (problem: CallError) => void }[] =
    [];
  const watchAllWork: Calls["watchAllWork"] = (_input, onUpdate, onProblem) => {
    asked.push({ says: (rows) => onUpdate({ type: "whole", rows }), fails: onProblem });
    return () => undefined;
  };
  return { asked, watchAllWork };
}

const list = page.getByRole("complementary").filter({ hasText: "Needs you" });
const everything = "Everything waiting for you, in all projects.";

async function neverMoreThanItKnows({ asked }: ReturnType<typeof silentServer>) {
  await expect.element(list.getByText("Loading…")).toBeVisible();
  expect(list.element().textContent).not.toMatch(/Everything waiting|Nothing/);
  asked.at(-1)!.fails(connectionLost());
  await expect.element(list.getByRole("alert").getByText("The connection is lost.")).toBeVisible();
  expect(list.element().textContent).not.toMatch(/Loading|Everything waiting|Nothing/);
  const before = asked.length;
  await list.getByRole("button", { name: "Try again" }).click();
  expect(asked.length).toBe(before + 1);
  await expect.element(list.getByText("Loading…")).toBeVisible();
  // The button is gone, and the keyboard is still in the list.
  expect(list.element().contains(document.activeElement)).toBe(true);
  asked.at(-1)!.says([]);
  await expect.element(list.getByText("Nothing needs you")).toBeVisible();
}

// The app keeps the list for as long as it is open, so only the first test here can have none.
it("says beside a chat that it loads, and what is wrong", async () => {
  const server = silentServer();
  Object.assign(callsFor(ENVIRONMENT_ID), { watchAllWork: server.watchAllWork });
  await using screen = await wholeApp(addressOf.chat("plain"), {
    threads: [threadWithHistory("plain", 2)],
  });
  await screen.getByRole("button", { name: /^Needs you/ }).click();
  await neverMoreThanItKnows(server);
});

it("says so beside a drawing too", async () => {
  const server = silentServer();
  const { watchAllWork } = server;
  await using _screen = await liveExample("done", () => ({ watchAllWork })).show({
    page: "needsYou",
  });
  await neverMoreThanItKnows(server);
});

const waits = rows.filter(({ workId }) => workId === "agent-offers");

it("loads again after a lost connection, and does not call the old list everything", async () => {
  const { asked, watchAllWork } = silentServer();
  await using _screen = await liveExample("done", () => ({ watchAllWork })).show({
    page: "needsYou",
  });
  asked.at(-1)!.says(waits);
  await expect.element(list.getByText(everything)).toBeVisible();
  asked.at(-1)!.fails(connectionLost());
  await list.getByRole("button", { name: "Try again" }).click();
  await expect.element(list.getByText("Loading…")).toBeVisible();
  await expect.element(list.getByText(everything)).not.toBeInTheDocument();
  // What was known stays on the screen.
  await expect.element(list.getByRole("button", { name: "24 hours" })).toBeVisible();
  asked.at(-1)!.says(waits);
  await expect.element(list.getByText(everything)).toBeVisible();
});

it("keeps the keyboard in the list when the connection comes back by itself", async () => {
  const { asked, watchAllWork } = silentServer();
  await using _screen = await liveExample("done", () => ({ watchAllWork })).show({
    page: "needsYou",
  });
  asked.at(-1)!.says(waits);
  asked.at(-1)!.fails(connectionLost());
  const again = list.getByRole("button", { name: "Try again" });
  await expect.element(again).toBeVisible();
  (again.element() as HTMLElement).focus();
  asked.at(-1)!.says(waits);
  await expect.element(again).not.toBeInTheDocument();
  expect(list.element().contains(document.activeElement)).toBe(true);
});

it("says what is wrong when one of the works cannot be read, and reads it again", async () => {
  const { asked, watchAllWork } = silentServer();
  const answers: (() => void)[] = [];
  let fails: (problem: CallError) => void = () => undefined;
  const live = liveExample("done", (base) => ({
    watchAllWork,
    watchWork: (input, onUpdate, onProblem) => {
      if (input.workId !== "agent-offers") return base.watchWork(input, onUpdate, onProblem);
      answers.push(() => base.watchWork(input, onUpdate, onProblem));
      fails = onProblem;
      return () => undefined;
    },
  }));
  const problem = new CallError({
    reason: "failed",
    message: "This work cannot be read.",
    nextAction: "Try again.",
  });
  // Once before the work is known, and once when it is.
  await using _screen = await live.show({ page: "needsYou" });
  asked.at(-1)!.says(waits);
  await expect.element(list.getByText("Loading…")).toBeVisible();
  for (const _time of ["first", "second"]) {
    fails(problem);
    await expect.element(list.getByRole("alert").getByText(problem.message)).toBeVisible();
    expect(list.element().textContent).not.toMatch(/Loading|Everything waiting|Nothing/);
    const before = answers.length;
    await list.getByRole("button", { name: "Try again" }).click();
    expect(answers.length).toBe(before + 1);
    await expect.element(list.getByText("Loading…")).toBeVisible();
    answers.at(-1)!();
    await expect.element(list.getByRole("button", { name: "24 hours" })).toBeVisible();
    await expect.element(list.getByText(everything)).toBeVisible();
  }
});
