// The top line of a chat in the whole app: the same as above its drawing, and in every window.
import type * as Context from "effect/Context";
import { describe, expect, it, onTestFinished, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

// Both pages load late, and their first transform takes longer than a test may.
import "../components/ChatView";
import "./pages";
import type { FakeDriver } from "../../test/fakeEnvironment";
import { threadWithHistory } from "../../test/fakeEnvironment";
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

const long =
  "Send the pickup messages again that failed, but never twice, and tell the shop about it";
const plain = (title: string) => ({ ...threadWithHistory("plain", 1), title });
const ofStep = { ...threadWithHistory("question-chat-plan", 1), title: "Plan the retry rules" };

const nameButton = (screen: App, name: string) =>
  screen.getByRole("button", { name: `Thread actions for ${name}` });

// Where the parts of the top line are, that a chat and its drawing both have.
async function places(screen: App, name: string) {
  const switcher = screen.getByRole("group", { name: "How to show this work" });
  await expect.element(switcher).toBeVisible();
  const header = switcher.element().closest("header")!;
  const words = (text: string) => {
    const walk = document.createTreeWalker(header, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      if (walk.currentNode.textContent !== text) continue;
      const range = document.createRange();
      range.selectNodeContents(walk.currentNode);
      if (range.getBoundingClientRect().width > 0) return range.getBoundingClientRect();
    }
    throw new Error(`"${text}" is not in the top line.`);
  };
  const top = header.getBoundingClientRect();
  const box = switcher.element().getBoundingClientRect();
  return {
    height: top.height,
    line: getComputedStyle(header).borderBottomWidth,
    colour: getComputedStyle(header).backgroundColor,
    "project left": words("render").left,
    "project top": words("render").top,
    "project right": words("render").right,
    "sign left": words("/").left,
    "name left": words(name).left,
    "name top": words(name).top,
    "switch left": box.left,
    "switch top": box.top,
    "switch right": box.right,
  };
}

function expectSame(one: Awaited<ReturnType<typeof places>>, other: typeof one) {
  for (const [what, value] of Object.entries(one)) {
    const there = other[what as keyof typeof one];
    if (typeof value !== "number" || typeof there !== "number") expect(there, what).toBe(value);
    else expect(Math.abs(there - value), `${what}: ${value} and ${there}`).toBeLessThanOrEqual(1);
  }
}

describe("a chat and its drawing", () => {
  it.each(["Show last tried time", long])("have the same top line for %s", async (name) => {
    await using screen = await wholeApp(addressOf.chat("plain"), { threads: [plain(name)] });
    await expect.element(nameButton(screen, name)).toBeVisible();
    const chat = await places(screen, name);
    await screen.getByRole("button", { name: "Drawing", exact: true }).click();
    await expect.element(screen.getByRole("group", { name: "The drawing" })).toBeVisible();
    expectSame(chat, await places(screen, name));
  });

  it.each(["Retry failed pickup messages", long])(
    "have the same top line for a step of %s",
    async (title) => {
      // So wide that the sidebar stays beside the panel of the step.
      const given = { threads: [ofStep], works: ["question"], title, width: 1680 };
      await using screen = await wholeApp(addressOf.chat(ofStep.id), given);
      const name = screen.getByRole("heading", { level: 2, name: title });
      await expect.element(name).toBeVisible();
      await expect
        .element(screen.getByRole("button", { name: "Copy for debugging" }))
        .toBeVisible();
      const chat = await places(screen, title);
      // The name is that of the work, so a click on it renames no chat.
      await name.dblClick();
      await expect
        .element(screen.getByRole("textbox", { name: "Thread title" }))
        .not.toBeInTheDocument();
      await expect.element(screen.getByRole("menu")).not.toBeInTheDocument();
      await screen.getByRole("button", { name: "Drawing", exact: true }).click();
      await expect.element(screen.getByRole("group", { name: "The drawing" })).toBeVisible();
      expectSame(chat, await places(screen, title));
    },
  );
});

const linksOf = (screen: App) =>
  screen.getByRole("navigation", { name: "What waits for you, and this project" });

/** On how many lines the links, the switch and the app's buttons are, when none lies over another. */
function linesOf(nav: Element, [name, view, ...more]: Element[], width: number) {
  expect(nav.scrollWidth).toBeLessThanOrEqual(nav.clientWidth);
  const end = nav.closest("header")!.getBoundingClientRect().bottom + 1;
  const controls = document.querySelector("[data-workspace-titlebar-controls]")!;
  const boxes = [nav, view!, controls, name!, ...more].map((one) => one.getBoundingClientRect());
  for (const [index, one] of boxes.entries()) {
    expect(one.right).toBeLessThanOrEqual(width);
    expect(one.bottom).toBeLessThanOrEqual(end);
    for (const other of boxes.slice(index + 1)) {
      const beside = one.right <= other.left || other.right <= one.left;
      const apart = beside || one.bottom <= other.top || other.bottom <= one.top;
      expect(apart, JSON.stringify([one, other])).toBe(true);
    }
  }
  const [links, change, corner] = boxes;
  return 1 + Number(links!.top >= change!.bottom) + Number(change!.top >= corner!.bottom);
}

describe("the links above a chat", () => {
  it("lead to the memory and the templates of its project", async () => {
    await using screen = await wholeApp(addressOf.chat("plain"), { threads: [plain("Birds")] });
    await linksOf(screen).getByRole("button", { name: "Memory" }).click();
    await vi.waitFor(() =>
      expect(screen.router.state.location.pathname).toMatch(/^\/project\/.*\/memory$/),
    );
  });

  it("have no memory and no templates without a project", async () => {
    await using screen = await wholeApp(addressOf.chat("plain"), {
      threads: [plain("Birds")],
      scratchWorkspaceRoot: "/workspace/render",
    });
    await expect.element(linksOf(screen).getByRole("button", { name: /^Needs you/ })).toBeVisible();
    await expect
      .element(linksOf(screen).getByRole("button", { name: "Memory" }))
      .not.toBeInTheDocument();
    await screen.getByRole("button", { name: "Drawing", exact: true }).click();
    await expect.element(screen.getByRole("group", { name: "The drawing" })).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Templates" })).not.toBeInTheDocument();
  });

  it.each([
    { width: 360, letters: "100%", lines: 2 },
    { width: 768, letters: "100%", lines: 2 },
    { width: 1024, letters: "100%", lines: 1 },
    { width: 1440, letters: "100%", lines: 1 },
    { width: 768, letters: "150%", lines: 2 },
    { width: 1440, letters: "150%", lines: 1 },
    // With so little room the name and the switch go below the app's buttons too.
    { width: 360, letters: "150%", lines: 3 },
    { width: 360, letters: "200%", lines: 3 },
    { width: 768, letters: "200%", lines: 3 },
    { width: 400, letters: "100%", lines: 3, windowButtons: "90px" },
    { width: 1440, letters: "100%", lines: 1, windowButtons: "90px" },
  ])("lie over nothing at $width, letters $letters, window buttons $windowButtons", async (at) => {
    const { width, letters, lines, windowButtons } = at;
    const root = document.documentElement.style;
    root.setProperty("font-size", letters, "important");
    // The desktop app has the window's own buttons at the left when the side bar is folded.
    if (windowButtons) root.setProperty("--workspace-controls-left", windowButtons, "important");
    onTestFinished(() => {
      root.removeProperty("font-size");
      root.removeProperty("--workspace-controls-left");
    });
    await using screen = await wholeApp(addressOf.chat("plain"), { threads: [plain(long)], width });
    const links = linksOf(screen);
    await expect.element(links).toBeVisible();
    const fold = screen.getByRole("button", { name: /^Toggle main sidebar/ }).first();
    const inSight = [
      nameButton(screen, long),
      screen.getByRole("group", { name: "How to show this work" }),
      ...(windowButtons || width < 768 ? [fold] : []),
    ];
    if (windowButtons && width > 767) {
      await fold.click();
      await vi.waitFor(() =>
        expect(document.querySelector("[data-sidebar-state=collapsed]")).not.toBeNull(),
      );
    }
    // The side bar takes a moment to fold.
    await vi.waitFor(() => {
      const nav = links.element();
      expect(
        linesOf(
          nav,
          inSight.map((one) => one.element()),
          width,
        ),
      ).toBe(lines);
    });
  });
});

describe("Needs you over a chat", () => {
  const given = { threads: [plain("Birds"), ofStep], works: ["question", "permission"] };
  const button = (screen: App) => screen.getByRole("button", { name: /^Needs you/ });

  it("keeps the half written message, and gives the keyboard back", async () => {
    await using screen = await wholeApp(addressOf.chat("plain"), given);
    const box = screen.getByTestId("composer-editor");
    await box.click();
    await userEvent.keyboard("Add an o");
    await expect.element(button(screen)).toHaveTextContent("Needs you2");
    await button(screen).click();
    const list = screen.getByRole("complementary").filter({ hasText: "Everything waiting" });
    await expect.element(list).toBeVisible();
    // Its keys answer, and none of them is written into the message.
    await userEvent.keyboard("x");
    await userEvent.keyboard("{Escape}");
    await expect.element(list).not.toBeInTheDocument();
    await expect.element(button(screen)).toHaveFocus();
    await button(screen).click();
    await expect.element(list).toBeVisible();
    await button(screen).click();
    await expect.element(list).not.toBeInTheDocument();
    await expect.element(box).toHaveTextContent("Add an o");
    expect(screen.router.state.location.pathname).toBe(addressOf.chat("plain"));
    // The number is there at once on the drawing too, and never says that nothing waits.
    const said = new Set<string | null>();
    const watch = new MutationObserver(() => {
      for (const one of button(screen).elements()) said.add(one.textContent);
    });
    onTestFinished(() => watch.disconnect());
    watch.observe(document.body, { subtree: true, childList: true, characterData: true });
    await screen.getByRole("button", { name: "Drawing", exact: true }).click();
    await expect.element(screen.getByRole("group", { name: "The drawing" })).toBeVisible();
    expect([...said]).toEqual(["Needs you2"]);
  });

  it("answers what this step waits for first, with a number", async () => {
    await using screen = await wholeApp(addressOf.chat(ofStep.id), given);
    await button(screen).click();
    const list = screen.getByRole("complementary").filter({ hasText: "Everything waiting" });
    await expect.element(list.getByRole("listitem").first()).toBeVisible();
    await vi.waitFor(() => expect(document.activeElement?.hasAttribute("data-request")).toBe(true));
    await userEvent.keyboard("1");
    await vi.waitFor(() => expect(screen.sent).toHaveLength(1));
    expect(screen.sent[0]).toMatchObject({ runId: expect.stringMatching(/^question-/) });
  });
});
