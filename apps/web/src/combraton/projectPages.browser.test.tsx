// The one top line of the pages of a project: where it is, the way back, and what waits beside it.
import type * as Context from "effect/Context";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

// The pages load late, and their first transform takes longer than a test may.
import "../components/ChatView";
import "./pages";
import type { FakeDriver } from "../../test/fakeEnvironment";
import { threadWithHistory } from "../../test/fakeEnvironment";
import { aMoment } from "./liveExample";
import { nameInHead, rename } from "./stepForm";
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

const given = { threads: [threadWithHistory("plain", 3)], works: ["permission"] };
const template = `${addressOf.project("templates")}?template=build-then-review`;

const link = (name: string | RegExp) =>
  page.getByRole("navigation", { name: /project$/ }).getByRole("button", { name });
const needsYou = () => link(/^Needs you/);
const back = () => page.getByRole("button", { name: "Back", exact: true });
const list = () => page.getByRole("complementary").filter({ hasText: "Everything waiting" });
const title = (name: string) => page.getByRole("heading", { level: 1, name, exact: true });
const boxOf = (one: { element: () => Element }) => one.element().getBoundingClientRect();
const at = (screen: App) => screen.router.state.location.pathname;

// From the chat to the page, as a person goes there.
async function comeTo(name: "Memory" | "Templates", more: object = {}) {
  const screen = await wholeApp(addressOf.chat("plain"), { ...given, ...more });
  await link(name).click();
  await expect.element(title(name)).toBeVisible();
  return screen;
}

describe("the top line of a project's pages", () => {
  it.each([
    { name: "Memory", address: addressOf.project("memory"), width: 1440 },
    { name: "Templates", address: addressOf.project("templates"), width: 1440 },
    { name: "Templates", address: addressOf.project("setup"), width: 1280 },
    { name: "Edit template", address: template, width: 1440 },
  ])("is that of a drawing on $name at $width px", async ({ name, address, width }) => {
    const placesOf = () => {
      const header = needsYou().element().closest("header")!;
      const links = [needsYou(), link("Memory"), link("Templates")].map(boxOf);
      return [header.offsetHeight, ...links.flatMap(({ top, right }) => [top, right])];
    };
    const onDrawing = await (async () => {
      await using _ = await wholeApp(addressOf.drawing("plain"), { ...given, width });
      await expect.element(needsYou()).toHaveTextContent("Needs you1");
      return placesOf();
    })();
    await using _ = await wholeApp(address, { ...given, width });
    await expect.element(title(name)).toBeVisible();
    await expect.element(needsYou()).toHaveTextContent("Needs you1");
    expect(placesOf()).toEqual(onDrawing);
    expect(boxOf(back()).right).toBeLessThan(boxOf(title(name)).left);
    const lit = needsYou().element().closest("nav")!.querySelectorAll("[aria-pressed='true']");
    expect([...lit].map((one) => one.textContent)).toEqual(name === "Edit template" ? [] : [name]);
  });

  it("says on a phone which page is open, where a drawing has these links behind one button", async () => {
    await using _ = await wholeApp(addressOf.project("memory"), { ...given, width: 360 });
    await expect.element(title("Memory")).toBeVisible();
    await expect.element(link("Memory")).toHaveAttribute("aria-pressed", "true");
    const places = [needsYou(), link("Memory"), link("Templates")].map(boxOf);
    expect(places.every(({ left, right }) => left >= 0 && right <= 360)).toBe(true);
  });

  it.each(["Memory", "Templates"] as const)("goes back from %s in three ways", async (name) => {
    await using screen = await comeTo(name);
    const ways = [
      () => link(name).click(),
      () => back().click(),
      () => userEvent.keyboard("{Escape}"),
    ];
    for (const goBack of ways) {
      if (at(screen) === addressOf.chat("plain")) await link(name).click();
      await expect.element(title(name)).toBeVisible();
      await goBack();
      await expect.poll(() => at(screen)).toBe(addressOf.chat("plain"));
    }
  });

  it("leads out of a page that was opened by its address", async () => {
    await using screen = await wholeApp(addressOf.project("memory"), given);
    await back().click();
    await expect.poll(() => at(screen)).not.toBe(addressOf.project("memory"));
  });
});

describe("Escape on a project's page", () => {
  it("closes what lies over the page first", async () => {
    await using screen = await comeTo("Memory");
    await page.getByRole("button", { name: "Add a note" }).click();
    await expect.element(page.getByRole("dialog")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
    await userEvent.keyboard("{ControlOrMeta>}k{/ControlOrMeta}");
    const palette = page.getByRole("dialog");
    await expect.element(palette).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(palette).not.toBeInTheDocument();
    expect(at(screen)).toBe(addressOf.project("memory"));
  });

  it("stays while something is typed in a field, and goes once it is not", async () => {
    await using screen = await comeTo("Templates");
    const rules = page.getByRole("textbox", { name: "Your rules for drawing" });
    await rules.fill("Always run the tests.");
    await userEvent.keyboard("{Escape}");
    await userEvent.click(page.getByRole("heading", { level: 2, name: "Templates" }));
    await userEvent.keyboard("{Escape}");
    await aMoment();
    expect(at(screen)).toBe(addressOf.project("templates"));
    await rules.fill("");
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => at(screen)).toBe(addressOf.chat("plain"));
  });
});

describe("the list of what waits, on a project's page", () => {
  it.each([
    { name: "Memory", width: 1440, beside: true },
    { name: "Templates", width: 1240, beside: true },
    { name: "Templates", width: 1184, beside: false },
    { name: "Memory", width: 360, beside: false },
  ] as const)("opens beside $name at $width px: $beside", async ({ name, width, beside }) => {
    await using screen = await comeTo(name, { width });
    await needsYou().click();
    await expect.element(list()).toBeVisible();
    const panel = boxOf(list());
    expect([panel.width, panel.right]).toEqual([Math.min(440, width), width]);
    const main = [...document.querySelectorAll("main")].at(-1)!;
    expect(main.getBoundingClientRect().right).toBe(beside ? panel.left : width);
    await userEvent.keyboard("{Escape}");
    await expect.element(list()).not.toBeInTheDocument();
    await expect.element(needsYou()).toHaveFocus();
    expect(at(screen)).toBe(addressOf.project(name.toLowerCase()));
    await needsYou().click();
    await expect.element(list()).toBeVisible();
    // Another page of the project is not opened under it.
    await link(name === "Memory" ? "Templates" : "Memory").click();
    await expect.element(list()).not.toBeInTheDocument();
  });

  it("answers with a number, as on a chat", async () => {
    await using screen = await comeTo("Memory");
    await needsYou().click();
    await expect.poll(() => document.activeElement?.closest("[data-request]")).not.toBeNull();
    await userEvent.keyboard("1");
    await expect.poll(() => screen.sent).toHaveLength(1);
  });

  it("takes the place of a step's panel, which comes back with what was typed", async () => {
    await using screen = await wholeApp(`${template}&step=build`, given);
    await (await rename()).fill("Build it well");
    const name = nameInHead("Build it well");
    await needsYou().click();
    await expect.element(list()).toBeVisible();
    await expect.element(name).not.toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await expect.element(list()).not.toBeInTheDocument();
    await expect.element(name).toBeVisible();
    // A click on a card opens its step again, also the one that was open before.
    await needsYou().click();
    await expect.element(list()).toBeVisible();
    await page
      .getByRole("button", { name: /^Build it well/ })
      .first()
      .click();
    await expect.element(list()).not.toBeInTheDocument();
    await expect.element(name).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(name).not.toBeInTheDocument();
    // It has changes that are not saved, so Escape goes no further.
    await userEvent.keyboard("{Escape}");
    await aMoment();
    expect(at(screen)).toBe(addressOf.project("templates"));
    await expect.element(title("Edit template")).toBeVisible();
  });
});
