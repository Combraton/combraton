// An example that a test draws on, and where its cards, handles and arrows are on the page.
import { expect } from "vite-plus/test";

import { liveExample, rememberPanel } from "./liveExample";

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

/**
 * Shows an example whose server keeps every change. The panel of the whole workflow is hidden, so
 * that the drawing has the page for itself until a step is opened.
 */
export async function showAgain(name = "edit", width?: number) {
  const example = liveExample(name, () => ({ changeWorkflow: (input) => saves(input) }));
  const remembered = rememberPanel("hidden");
  const screen = await example.show({}, width);
  await expect.element(screen.getByRole("button", { name: "Fit" })).toBeVisible();
  const leave = screen[Symbol.asyncDispose];
  return Object.assign(screen, {
    // What another window or an agent does to it meanwhile.
    changeWork: example.changeWork,
    [Symbol.asyncDispose]: async () => {
      remembered[Symbol.dispose]();
      await leave();
    },
  });
}

/** As `showDrawing`, on a computer where these cards of it were moved. */
export function showMoved(name: string, cards: Readonly<Record<string, object>>, width?: number) {
  localStorage.setItem("combraton.moved-cards", JSON.stringify([{ workId: name, cards }]));
  return showAgain(name, width);
}

/** The steps whose places are kept on this computer. */
export const keptSteps = () => {
  const [work] = JSON.parse(localStorage.getItem("combraton.moved-cards") ?? "[]");
  return Object.keys(work?.cards ?? {});
};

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

/** The steps of which at least a part can be seen. */
export function inSight() {
  const seen = ground().getBoundingClientRect();
  return steps().filter((id) => {
    const box = card(id ?? "").getBoundingClientRect();
    return (
      box.right > seen.left &&
      box.left < seen.right &&
      box.bottom > seen.top &&
      box.top < seen.bottom
    );
  });
}

/**
 * A pointer that is pressed on something, for what a test cannot do with the real one. It gives the
 * page a moment after each event, as a hand does.
 */
export function pointerOn(element: Element, start: Partial<PointerEventInit> = {}) {
  element.setPointerCapture = () => undefined;
  return async (kind: string, x: number, y: number, more: Partial<PointerEventInit> = {}) => {
    const at = { clientX: x, clientY: y, buttons: kind === "pointerup" ? 0 : 1 };
    const about = { bubbles: true, pointerId: 1, pointerType: "mouse", ...at, ...start, ...more };
    element.dispatchEvent(new PointerEvent(kind, about));
    await new Promise(requestAnimationFrame);
  };
}
