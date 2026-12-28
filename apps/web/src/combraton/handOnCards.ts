// The hand of a person on the cards of a drawing, and where the cards are then.
import { userEvent } from "vite-plus/test/browser";

import { card, ground, opener, pointerOn } from "./drawnExample";

/** Everything that is kept on this computer about moved cards, one entry for each path. */
export const kept = () => JSON.parse(localStorage.getItem("combraton.moved-cards") ?? "[]");

/** Where a card is on the screen. */
export const boxOf = (stepId: string) => card(stepId).getBoundingClientRect();

/** Whether one card lies over another. */
export const hides = (one: string, other: string) => {
  const [a, b] = [boxOf(one), boxOf(other)];
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
};

/** Drags a card with the middle to a point of the ground. */
export async function dragTo(stepId: string, x: number, y: number) {
  await userEvent.dragAndDrop(opener(stepId), ground(), { targetPosition: { x, y } });
}

/** Takes hold of a card and brings its corner to a point of the screen, without letting go. */
export async function holdAt(stepId: string, x: number, y: number) {
  const { left, top } = boxOf(stepId);
  const send = pointerOn(opener(stepId));
  await send("pointerdown", left + 20, top + 20);
  await send("pointermove", left + 40, top + 40);
  await send("pointermove", x + 20, y + 20);
  return { letGo: () => send("pointerup", x + 20, y + 20) };
}
