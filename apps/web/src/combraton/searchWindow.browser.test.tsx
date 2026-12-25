// The search window: chats, workflows and templates in the order of the design, then the app's actions.
import type * as Context from "effect/Context";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

// The pages load late, and their first transform takes longer than a test may.
import "../components/ChatView";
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

const chats = ["one", "two", "three", "four"].map((name) => ({
  ...threadWithHistory(name, 3),
  title: `Retry chat ${name}`,
}));
const given = { threads: chats, works: ["permission", "done", "draft", "two-paths"] };
const field = () => page.getByRole("dialog").getByRole("combobox");
const options = () => [...document.querySelectorAll<HTMLElement>("[role='option']")];

const find = async (words = "") => {
  await userEvent.keyboard("{ControlOrMeta>}k{/ControlOrMeta}");
  await expect.element(field()).toHaveFocus();
  if (words !== "") await userEvent.keyboard(words);
};

async function onDrawing(more: object = {}) {
  const screen = await wholeApp(addressOf.work("done"), { ...given, ...more });
  await expect.element(page.getByRole("group", { name: "The drawing" })).toBeVisible();
  return screen;
}

// The names of the groups with how many lines of each are on the screen, from the top.
function groups(): readonly (readonly [string, number])[] {
  const list = page.getByRole("dialog").getByRole("listbox").element();
  const found: [string, number][] = [];
  const all = list.querySelectorAll<HTMLElement>(
    "[data-slot='command-group-label'], [role='option']",
  );
  const inOrder = [...all].toSorted(
    (one, other) => one.getBoundingClientRect().top - other.getBoundingClientRect().top,
  );
  for (const one of inOrder) {
    if (one.role !== "option") found.push([one.textContent, 0]);
    else if (found.length > 0) found.at(-1)![1] += 1;
  }
  return found;
}

describe("the search window", () => {
  it("shows three chats, three workflows and three templates, and then the actions", async () => {
    await using _ = await onDrawing();
    await find();
    await expect
      .poll(() => groups().slice(0, 3))
      .toEqual([
        ["Chats", 3],
        ["Workflows", 3],
        ["Templates", 3],
      ]);
    // All of them are seen at once.
    const last = options()[8]!.getBoundingClientRect().bottom;
    const end = document.querySelector("[data-slot='command-footer']")!.getBoundingClientRect().top;
    expect(last).toBeLessThanOrEqual(end);
    // Where a thing is, or what it does, stands at the right end of its line. And no line has a sign.
    for (const line of options().slice(0, 9)) {
      const right = line.lastElementChild!;
      expect(right.textContent).toMatch(/^(Use it|\S+)$/);
      expect(line.getBoundingClientRect().right - right.getBoundingClientRect().right).toBeLessThan(
        16,
      );
      expect(line.querySelector("svg")).toBeNull();
    }
  });

  it("keeps that order when a word is typed", async () => {
    await using _ = await onDrawing();
    await find("re");
    await expect
      .poll(() =>
        groups()
          .map(([name]) => name)
          .slice(0, 3),
      )
      .toEqual(["Chats", "Workflows", "Templates"]);
    await expect.poll(() => groups()[0]![1]).toBeGreaterThan(3);
  });

  it("says when it could not read the templates", async () => {
    const listTemplates = async () => Promise.reject(new Error("The folder is gone."));
    await using _ = await onDrawing({ project: { listTemplates } });
    await find();
    const said = page.getByRole("dialog").getByText("The templates could not be read.");
    await expect.element(said).toBeVisible();
    await userEvent.keyboard("review");
    await expect.element(said).toBeVisible();
  });

  it("finds a workflow and opens it", async () => {
    await using screen = await wholeApp(addressOf.chat("one"), given);
    await expect.element(page.getByRole("button", { name: "Keyboard", exact: true })).toBeVisible();
    await find("retry");
    await expect.element(page.getByText("Workflows", { exact: true })).toBeVisible();
    const found = page.getByRole("option", { name: /^Retry failed/ }).first();
    await expect.element(found).toBeVisible();
    await found.click();
    await expect.poll(() => screen.router.state.location.pathname).toMatch(/^\/work\//);
  });

  it("finds a template and asks what it needs", async () => {
    await using _ = await onDrawing();
    await find("build, then");
    const found = page.getByRole("option", { name: /Build, then review/ });
    await expect.element(found.getByText("Use it", { exact: true })).toBeVisible();
    await found.click();
    await expect.element(page.getByRole("dialog", { name: /^Use “|^Use "/ })).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Show the drawing" })).toBeVisible();
  });
});
