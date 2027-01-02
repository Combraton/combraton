// The Plan has every command that Run starts, each on one line that is cut until it is opened. A cut
// line never counts as read, and the bar names what is left and leads there. That Run starts nothing
// before all were read is in `runReadsFirst`.
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { ends, isClear, linesOf } from "./clearSight";
import { aMoment, liveExample, openPlan, rememberPanel } from "./liveExample";
import { aReading, untilRead } from "./pressRun";

const toRead = page.getByRole("button", { name: /^\d+ commands? to read$/ });
const plan = page.getByRole("complementary", { name: "The whole workflow" });
const row = (name: string) => plan.getByRole("button", { name: new RegExp(`^${name}`) });
const inPlan = (stepId: string) =>
  document.querySelector<HTMLElement>(`aside [data-command="${stepId}"] code`);
const onCard = (stepId: string) =>
  document.querySelector<HTMLElement>(`[data-command-line="${stepId}"]`)!;
const isRead = (text: HTMLElement | null) =>
  text !== null && ends(text).every((one) => isClear(one, text));

describe("the commands in the Plan", () => {
  it("are all there, each on a line that does not count as read", async () => {
    await using _screen = await liveExample("edit-commands").show();
    await openPlan();
    await expect
      .element(plan.getByRole("heading", { name: "2 commands that run on your computer" }))
      .toBeVisible();
    for (const one of plan.getByRole("button", { expanded: false }).elements())
      expect(one.checkVisibility()).toBe(true);
    // Its line is in full view, and cut. The card of this one cannot show it whole either.
    await aReading();
    expect(document.querySelector("aside code")).toBeNull();
    await expect.element(toRead).toBeVisible();
  });

  it("open one after the other as the bar leads there, whole and in clear sight", async () => {
    await using _screen = await liveExample("edit-commands").show();
    // The bar counts what was read a moment after it was in sight. It leads on once that was read.
    const readNext = async () => {
      const before = toRead.element().textContent;
      await toRead.click();
      await expect.poll(() => toRead.elements()[0]?.textContent).not.toBe(before);
      await aReading();
    };
    await expect.element(toRead).toBeVisible();
    await readNext();
    await expect.poll(() => isRead(inPlan("notify"))).toBe(true);
    await expect
      .element(row("Run the notification tests"))
      .toHaveAttribute("aria-expanded", "true");
    while (toRead.elements().length > 0) await readNext();
    // Read once, it stays read, also when its line is cut again.
    await untilRead();
    await row("Run the notification tests").click();
    await aMoment();
    expect(toRead.elements()).toHaveLength(0);
  });

  it("count as read when the person opens the line", async () => {
    await using _screen = await liveExample("edit-commands").show();
    await expect.element(toRead).toBeVisible();
    const before = toRead.element().textContent;
    await openPlan();
    await row("Run the notification tests").click();
    await expect.poll(() => isRead(inPlan("notify"))).toBe(true);
    await expect.poll(() => toRead.elements()[0]?.textContent).not.toBe(before);
  });

  it.each([
    ["the panel is hidden", "hidden", {}, 1152],
    ["a step is open", "shown", { stepId: "all" }, 1152],
    ["the page is narrow", "shown", {}, 700],
  ] as const)("are led to also where %s", async (_which, as, place, width) => {
    using _panel = rememberPanel(as);
    await using _screen = await liveExample("edit-commands").show(place, width);
    await expect.element(toRead).toBeVisible();
    expect(inPlan("notify")).toBeNull();
    await toRead.click();
    await expect.element(plan).toBeVisible();
    await expect.poll(() => isRead(inPlan("notify"))).toBe(true);
    await expect.poll(() => document.activeElement).toBe(inPlan("notify"));
  });

  it("stay to be read where they are longer than the Plan, until every line was in sight", async () => {
    const { watchWork } = callsOf("edit-one");
    const example = liveExample("edit-one", () => ({ watchWork }));
    await using _screen = await example.show({ stepId: "only" }, 1152, 520);
    const field = page.getByRole("textbox", { name: "Command that must pass" });
    await field.fill(Array.from({ length: 40 }, (_, at) => `echo ${at + 1}`).join("\n"));
    const seen = new Set<number>();
    const look = async () => {
      await aReading();
      const text = inPlan("only");
      if (text === null) return;
      for (const [at, line] of linesOf(text).entries()) if (isClear(line, text)) seen.add(at);
    };
    await expect.element(toRead).toBeVisible();
    for (let presses = 0; toRead.elements().length > 0 && presses < 12; presses += 1) {
      await toRead.click();
      await look();
    }
    expect(toRead.elements()).toHaveLength(0);
    expect(seen.size).toBe(40);
    // The examples are one server for all tests of a file.
    onCard("only").closest("[data-step]")!.querySelector("button")!.click();
    await field.fill("npm test");
  });
});

describe("a command on a card", () => {
  it("is not read through the dimmed drawing, only once it is free", async () => {
    await using _screen = await liveExample("draft").show({ whole: "plan" }, 800);
    await expect.element(plan).toBeVisible();
    await aReading();
    // The bar lies under the panel, so the line below has the way to it.
    const under = page.getByRole("region", { name: "This drawing" });
    const inLayer = under.getByRole("button", { name: "1 command to read" });
    await expect.element(inLayer).toBeVisible();
    await inLayer.click();
    await expect.poll(() => isRead(inPlan("tests"))).toBe(true);
    await expect.element(inLayer).not.toBeInTheDocument();
  });
});
