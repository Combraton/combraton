// An example that a test draws on, and where its cards, handles and arrows are on the page.
import { expect } from "vite-plus/test";

import { liveExample } from "./liveExample";

/** Everything is saved at once, and each test has a server of its own. */
const saves = async ({ basedOn }: { readonly basedOn: number }) => ({
  problems: [],
  canRun: true,
  change: null,
  version: basedOn + 1,
});

/** Shows an example as `showAgain` does, on a computer where no card was moved yet. */
export function showDrawing(name = "edit", width?: number) {
  localStorage.clear();
  return showAgain(name, width);
}

/** Shows an example whose server keeps every change. */
export async function showAgain(name = "edit", width?: number) {
  const example = liveExample(name, () => ({ changeWorkflow: (input) => saves(input) }));
  const screen = await example.show({}, width);
  await expect.element(screen.getByRole("button", { name: "Fit" })).toBeVisible();
  return screen;
}

/** What can be seen and moved of the drawing. */
export const ground = () =>
  document.querySelector("[aria-label='The drawing']")!.parentElement!.parentElement!;

/** The card of a step. */
export const card = (stepId: string) =>
  document.querySelector<HTMLElement>(`[data-step="${stepId}"]`)!;

/** What opens the panel of a step: its whole card. */
export const opener = (stepId: string) => card(stepId).querySelector("button")!;

/** The round handle below a card. */
export const port = (stepId: string) => card(stepId).querySelector("[data-port]")!;

/** An arrow by the ids of its two steps, with a space between. */
export const arrow = (edge: string) =>
  document.querySelector<SVGElement>(`[data-arrow="${edge}"]`)!;

/** The ids of the steps that are drawn. */
export const steps = () =>
  [...document.querySelectorAll<HTMLElement>("[data-step]")].map(({ dataset }) => dataset.step);

/** The arrows that are drawn. */
export const arrows = () =>
  [...document.querySelectorAll<SVGElement>("[data-arrow]")].map(({ dataset }) => dataset.arrow);

/** Where the middle of a card is on the ground. */
export function middleOf(stepId: string) {
  const [box, from] = [card(stepId).getBoundingClientRect(), ground().getBoundingClientRect()];
  return { x: box.left + box.width / 2 - from.left, y: box.top + box.height / 2 - from.top };
}
