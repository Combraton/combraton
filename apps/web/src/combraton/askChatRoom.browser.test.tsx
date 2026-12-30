// The chat of the whole workflow where there is little room, as on a phone with letters twice as large.
import type { WorkPlace } from "@combraton/web";
import { claudeSignedOut } from "@combraton/web/examples/fake-host.tsx";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { aMoment, liveExample } from "./liveExample";

async function onPhone(name: string, at: Partial<WorkPlace>, height: number, isOut: boolean) {
  const root = document.documentElement;
  root.style.setProperty("font-size", "200%", "important");
  const live = liveExample(name, () => ({}), { host: isOut ? claudeSignedOut : {} });
  const screen = await live.show({ ...at, whole: "chat" }, 390, height);
  await page.viewport(390, height);
  await expect.element(page.getByRole("tabpanel", { name: "Chat" })).toBeInTheDocument();
  // A page counts its height in the letters that are set in the browser, which no test can change. So
  // this one gets by hand what its own style does in a low window.
  const main = document.querySelector<HTMLElement>("main[data-level=workflow]");
  if (main) Object.assign(main.style, { display: "block", overflow: "auto" });
  main?.querySelector<HTMLElement>("[role=tabpanel]")?.style.setProperty("overflow", "visible");
  await aMoment();
  return {
    [Symbol.asyncDispose]: async () => {
      root.style.removeProperty("font-size");
      await screen[Symbol.asyncDispose]();
    },
  };
}

/** Whether a finger at its first letters touches it, once the person has scrolled there. */
function isInReach(element: Element, block: ScrollLogicalPosition) {
  element.scrollIntoView({ block });
  const { left, top, height } = element.getBoundingClientRect();
  const touched = document.elementFromPoint(left + 12, top + Math.min(height / 2, 16));
  // A button that is off lets a touch through to what it stands in.
  return element.contains(touched) || (element.matches(":disabled") && touched !== null);
}

// What stands in something that is folded up is not there yet.
const all = (selector: string) =>
  [...document.querySelectorAll(selector)].filter((one) => one.checkVisibility());

/** What a person cannot get to, by its words. */
const outOfReach = () => [
  ...all("[role=tab]").filter((tab) => !isInReach(tab, "nearest")),
  ...all("[role=tabpanel] p:not(.sr-only)").filter((line) => !isInReach(line, "start")),
  ...all("[data-ask-foot] p, [data-ask-foot] textarea, [data-ask-foot] button").filter(
    (part) => !isInReach(part, "center"),
  ),
];

const cases = [
  ["ask-question", { page: "drawing" }, 844, false],
  ["ask-signed-out", { page: "drawing" }, 844, true],
  ["ask-question", { page: "workflow" }, 844, false],
  ["ask-signed-out", { page: "workflow" }, 844, true],
  ["ask-new", { page: "workflow" }, 844, false],
] satisfies readonly [string, Partial<WorkPlace>, number, boolean][];

it.each(cases)(
  "has every tab, line and button of %s in reach at %o, %i high",
  async (name, at, height, isOut) => {
    await using _phone = await onPhone(name, at, height, isOut);
    expect(outOfReach().map(({ textContent }) => textContent)).toEqual([]);
  },
);

const foot = () => document.querySelector("[data-ask-foot]")!.parentElement!.parentElement!;
const isStuck = () => getComputedStyle(foot()).position === "sticky";
const box = page.getByRole("textbox", { name: "To the whole workflow" });

// In a low window the head scrolls with all the rest, and in the other one only what is below the tabs.
it.each([
  ["ask-long", { page: "workflow" }, 400, "all"],
  ["ask-question", { page: "drawing" }, 600, "here"],
] satisfies readonly [string, Partial<WorkPlace>, number, string][])(
  "keeps the box of %s in sight until long words in it leave no room to read",
  async (name, at, height, scrolls) => {
    await using _screen = await liveExample(name).show({ ...at, whole: "chat" }, 1152, height);
    await aMoment();
    expect(isStuck()).toBe(true);
    await expect.element(box).toBeInViewport();
    await box.click();
    await box.fill(Array.from({ length: 10 }, (_, line) => `Line ${line}`).join("\n"));
    await expect.poll(isStuck).toBe(false);
    expect(foot().parentElement!.dataset["crowded"]).toBe(scrolls);
    await expect.element(box).toBeInViewport();
    expect(outOfReach().map(({ textContent }) => textContent)).toEqual([]);
    await box.fill("");
    await expect.poll(isStuck).toBe(true);
  },
);
