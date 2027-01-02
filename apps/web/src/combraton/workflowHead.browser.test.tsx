// The head of the whole workflow says where it is, in words and with a dot for each step.
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { liveExample } from "./liveExample";

const workflow = page.getByRole("complementary", { name: "The whole workflow" });

const looks = (selector: string) =>
  [...document.querySelectorAll(selector)].map((dot) => {
    const { backgroundColor, borderTopWidth, borderTopColor } = getComputedStyle(dot);
    return borderTopWidth === "0px" ? backgroundColor : `ring ${borderTopColor}`;
  });

it("draws the dot of each step as its card does", async () => {
  // Four are done, one works again, one has not begun, and the tests failed.
  await using _screen = await liveExample("second-round").show();
  await expect.element(workflow).toBeVisible();
  const inHead = looks("aside [data-dots] > *");
  const ring = expect.stringMatching(/^ring /);
  const full = expect.not.stringMatching(/^ring /);
  expect(inHead).toEqual([ring, ring, ring, ring, full, full, full]);
  // The four states have four looks.
  expect(new Set(inHead).size).toBe(4);
  expect(inHead).toEqual(looks("[data-step] [data-dot]"));
});

it("says the state in whole words on a phone", async () => {
  await using screen = await liveExample("draft").show({}, 360);
  await screen.getByRole("button", { name: "Show the whole workflow", exact: true }).click();
  const words = workflow.getByText("Draft, 7 steps", { exact: true });
  await expect.element(words).toBeVisible();
  expect(words.element().scrollWidth).toBeLessThanOrEqual(words.element().clientWidth);
});
