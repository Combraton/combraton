// The panel on a phone whose letters are twice as large. Everything in it has to be reachable there.
import type { RunView } from "@combraton/drawing/views";
import type { WorkPlace } from "@combraton/web";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { liveExample } from "./liveExample";

const command = [
  ...Array.from({ length: 30 }, (_, at) => `rm -rf ./build/part/${at}`),
  "echo last",
];

const withLongCommand = (run: RunView): RunView => ({
  ...run,
  requests: run.requests.map((request) =>
    request.kind === "permission" ? { ...request, detail: command.join("\n") } : request,
  ),
});

async function onPhone(name: string, at: Partial<WorkPlace>) {
  const root = document.documentElement;
  root.style.setProperty("font-size", "200%", "important");
  const { show, change } = liveExample(name);
  change(withLongCommand);
  const screen = await show(at, 360);
  await page.viewport(360, 900);
  const panel = screen.getByRole("complementary");
  await expect.element(panel).toBeVisible();
  return {
    panel,
    [Symbol.asyncDispose]: async () => {
      root.style.removeProperty("font-size");
      await screen[Symbol.asyncDispose]();
    },
  };
}

/** Whether a finger could touch it where it is now. A button that is off lets a touch through. */
const isInReach = (element: Element) => {
  const { left, right, top, bottom } = element.getBoundingClientRect();
  const touched = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
  const isOnTop = element.contains(touched) || element.matches(":disabled");
  return left >= 0 && right <= 360 && isOnTop;
};

// Nobody expects to scroll sideways for a button, so only up and down counts.
const isInReachAfterScrolling = (element: Element) => {
  element.scrollIntoView({ block: "end" });
  for (let box = element.parentElement; box !== null; box = box.parentElement) box.scrollLeft = 0;
  return isInReach(element);
};

it("shows a long command to its end, both answers and the way to the drawing", async () => {
  await using phone = await onPhone("permission", { stepId: "build" });
  const { panel } = phone;
  const title = panel.getByRole("heading", { level: 2 }).element();
  // Its longest word has more than five letters, so letters below each other would be narrower.
  expect(title.getBoundingClientRect().width).toBeGreaterThan(250);
  const close = panel.getByRole("button", { name: "Show the drawing" }).element();
  expect(isInReach(close)).toBe(true);
  const text = panel.getByText(/echo last/).element();
  text.scrollIntoView({ block: "end" });
  const end = text.getBoundingClientRect();
  expect(text.contains(document.elementFromPoint(end.left + 30, end.bottom - 30))).toBe(true);
  for (const name of ["Allow once", "Don't allow", "Allow for this run"]) {
    expect(isInReachAfterScrolling(panel.getByRole("button", { name }).element())).toBe(true);
  }
  expect(isInReach(close)).toBe(true);
});

it.each([
  ["permission", { page: "needsYou" }],
  ["permission", { stepId: "build" }],
  ["agent-failed", { stepId: "build" }],
  ["done", { stepId: "tests" }],
  ["done", { stepId: "plan" }],
  ["two-paths", { stepId: "build" }],
  ["draft", { stepId: "build" }],
  ["draft", { stepId: "tests" }],
  ["draft", { whole: "plan" }],
  ["cannot-run", { whole: "plan" }],
  ["running", { whole: "plan" }],
] satisfies readonly [string, Partial<WorkPlace>][])(
  "has every button of %s in reach at %o",
  async (name, at) => {
    await using phone = await onPhone(name, at);
    const { panel } = phone;
    const close = panel.getByRole("button", { name: /^(Close|Show the drawing)$/ });
    await expect.element(close).toBeVisible();
    // What a closed line holds is in reach once it is open.
    for (const line of panel.element().querySelectorAll("details")) line.open = true;
    const hidden = [...panel.element().querySelectorAll("button, select, input, textarea")]
      .filter((one) => one.getBoundingClientRect().width > 0)
      .filter((one) => !isInReachAfterScrolling(one))
      .map((one) => one.getAttribute("aria-label") ?? one.textContent);
    expect(hidden).toEqual([]);
  },
);
