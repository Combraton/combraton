// The two parts at the end of the page Templates: the ways there, and what is typed in them.
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import type * as Context from "effect/Context";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

// The pages load late, and their first transform takes longer than a test may.
import "../components/ChatView";
import "./pages";
import type { FakeDriver } from "../../test/fakeEnvironment";
import { threadWithHistory } from "../../test/fakeEnvironment";
import { places } from "./unsavedPlaces";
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

const parts = [
  { address: "rules", name: "Your rules for drawing" },
  { address: "setup", name: "Before a run" },
] as const;

const part = (name: string) => page.getByRole("heading", { level: 2, name, exact: true });
const rules = () => page.getByRole("textbox", { name: "Your rules for drawing" });
const command = () => page.getByRole("textbox", { name: /^Command that makes/ });
const card = () => page.getByRole("button", { name: /^Use / }).first();

// The templates come later than everything else, and push both parts down.
function slowTemplates() {
  const { listTemplates } = callsOf("setup");
  let arrive = () => {};
  let asked = 0;
  const later = new Promise<void>((done) => (arrive = done));
  return {
    arrive: () => arrive(),
    asked: () => asked,
    given: {
      threads: [threadWithHistory("plain", 3)],
      project: {
        listTemplates: async (input: Parameters<typeof listTemplates>[0]) => {
          asked += 1;
          await later;
          return listTemplates(input);
        },
      },
    },
  };
}

it.each(parts)("opens at “$name” by its address, and stays there", async ({ address, name }) => {
  const slow = slowTemplates();
  await using _ = await wholeApp(addressOf.project(address), { ...slow.given, height: 700 });
  await expect.element(part(name)).toHaveFocus();
  slow.arrive();
  await expect.element(card()).toBeInTheDocument();
  await expect.element(part(name)).toBeInViewport({ ratio: 1 });
  await expect.element(card()).not.toBeInViewport();
  await expect.element(part(name)).toHaveFocus();
});

it("leads down from under the sentence, each time, and asks for the templates once", async () => {
  const slow = slowTemplates();
  slow.arrive();
  await using _ = await wholeApp(addressOf.project("templates"), { ...slow.given, height: 700 });
  await expect.element(card()).toBeVisible();
  for (const { name } of [...parts, ...parts]) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect.element(part(name)).toHaveFocus();
    await expect.element(part(name)).toBeInViewport({ ratio: 1 });
  }
  expect(slow.asked()).toBe(1);
});

it("lets the person look elsewhere while the templates are still coming", async () => {
  const slow = slowTemplates();
  await using _ = await wholeApp(addressOf.project("setup"), { ...slow.given, height: 700 });
  await expect.element(part("Before a run")).toHaveFocus();
  await userEvent.wheel(part("Before a run"), { delta: { y: -5000 } });
  slow.arrive();
  await expect.element(card()).toBeInViewport();
});

it("keeps typed rules and a typed setup while the person goes to Memory and comes back", async () => {
  const given = { threads: [threadWithHistory("plain", 3)] };
  await using _ = await wholeApp(addressOf.project("templates"), given);
  await rules().fill("Ask me before anything is deleted.");
  await command().fill("make ready");
  await page.getByRole("button", { name: "Memory", exact: true }).click();
  await expect.element(rules()).not.toBeInTheDocument();
  expect(places().toSorted()).toEqual([
    "Before a run in render",
    "Your rules for drawing in render",
  ]);
  await page.getByRole("button", { name: "Templates", exact: true }).click();
  await expect.element(rules()).toHaveValue("Ask me before anything is deleted.");
  await expect.element(command()).toHaveValue("make ready");
  await expect.poll(() => page.getByText("Not saved yet.").elements()).toHaveLength(2);
  await page.getByRole("button", { name: "Save rules" }).click();
  await page.getByRole("button", { name: "Save answer" }).click();
  await expect.poll(places).toEqual([]);
});

// A call that waits until the test lets it go.
function held() {
  let letGo = () => {};
  const over = new Promise<void>((done) => (letGo = done));
  return { over, letGo: () => letGo() };
}

const threads = [threadWithHistory("plain", 3)];
const goTo = (name: string) => page.getByRole("button", { name, exact: true }).click();

it.each([
  { slow: "rules", save: "Save rules", waits: rules, there: command, typed: "typed command" },
  { slow: "setup", save: "Save answer", waits: command, there: rules, typed: "Typed rules" },
] as const)("hides only the $slow while they are being saved", async (one) => {
  const saving = held();
  const answer = () => saving.over.then(() => ({}));
  const project = { saveDrawingRules: answer, saveProjectSetup: answer };
  await using _ = await wholeApp(addressOf.project("templates"), { threads, project });
  await rules().fill("Typed rules");
  await command().fill("typed command");
  await goTo(one.save);
  await goTo("Memory");
  await expect.element(rules()).not.toBeInTheDocument();
  await goTo("Templates");
  await expect.element(one.there()).toHaveValue(one.typed);
  await expect.element(one.waits()).not.toBeInTheDocument();
  saving.letGo();
  await expect.element(one.waits()).toBeVisible();
  await goTo(one.save === "Save rules" ? "Save answer" : "Save rules");
  await expect.poll(places).toEqual([]);
});

it("says once that the server failed, and asks again for both parts", async () => {
  const { getProject } = callsOf("setup");
  let isAway = true;
  let asked = 0;
  const project = {
    getProject: async (input: Parameters<typeof getProject>[0]) => {
      asked += 1;
      if (isAway) throw new Error("away");
      return getProject(input);
    },
  };
  await using _ = await wholeApp(addressOf.project("templates"), { threads, project });
  const again = page.getByRole("button", { name: "Try again" });
  await expect.element(again.first()).toBeVisible();
  await expect.element(card()).toBeVisible();
  expect(again.elements()).toHaveLength(1);
  expect(page.getByRole("alert").elements()).toHaveLength(1);
  expect(asked).toBe(1);
  await expect.element(part("Your rules for drawing")).toBeVisible();
  await expect.element(part("Before a run")).toBeVisible();
  isAway = false;
  await again.click();
  await expect.element(rules()).toBeVisible();
  await expect.element(command()).toBeVisible();
  await expect.element(again).not.toBeInTheDocument();
  expect(asked).toBe(2);
});
