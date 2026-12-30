// The page of all schedules in the whole app, and the ways that lead there and away.
import type * as Context from "effect/Context";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

// The pages load late, and their first transform takes longer than a test may.
import "../components/ChatView";
import "../components/settings/ScheduledTasksSettings";
import "./pages";
import type { FakeDriver } from "../../test/fakeEnvironment";
import { threadWithHistory } from "../../test/fakeEnvironment";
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

const given = {
  threads: [threadWithHistory("plain", 3)],
  works: ["schedule-on", "schedule-paused", "done"],
};
const at = (screen: App) => screen.router.state.location.pathname;
const list = () => page.getByRole("list", { name: "All schedules" });

it("opens from the sidebar with as many rows as the number says, and a row opens the tab", async () => {
  await using screen = await wholeApp(addressOf.chat("plain"), given);
  const line = page.getByRole("button", { name: /^Schedules/ });
  await expect.element(line).toHaveTextContent("Schedules2");
  await line.click();
  await expect.element(list()).toBeVisible();
  expect(at(screen)).toBe("/schedules");
  const rows = list().getByRole("listitem");
  expect(rows.elements()).toHaveLength(2);
  await expect.element(rows.first().getByText("It paused itself.")).toBeVisible();
  await rows.nth(1).getByRole("button").first().click();
  await expect.poll(() => at(screen)).toBe(addressOf.work("schedule-on"));
  const tab = page.getByRole("tab", { name: "Schedule", exact: true });
  await expect.element(tab).toHaveAttribute("aria-selected", "true");
});

it("leads from a pause to the page of the yes", async () => {
  await using screen = await wholeApp("/schedules", given);
  await list()
    .getByRole("button", { name: /^Read it and switch it on:/ })
    .click();
  await expect.poll(() => at(screen)).toBe(addressOf.work("schedule-paused"));
  expect(screen.router.state.location.href).toContain("page=schedule");
});

it("and the app's scheduled tasks lead to each other", async () => {
  await using screen = await wholeApp("/schedules", given);
  await page.getByRole("main").getByRole("button", { name: "Scheduled tasks" }).click();
  await expect.poll(() => at(screen)).toBe("/settings/scheduled-tasks");
  await page.getByRole("link", { name: /are under Schedules$/ }).click();
  await expect.poll(() => at(screen)).toBe("/schedules");
  await expect.element(list()).toBeVisible();
});
