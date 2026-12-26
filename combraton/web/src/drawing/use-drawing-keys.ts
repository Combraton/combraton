// What our keys do on a drawing, from the moment it is on the screen.
import { cardOf, usePageKeys } from "../keys/page-keys.tsx";
import type { useHands } from "./use-hands.ts";
import type { useRoving } from "./use-roving.ts";
import type { useView } from "./use-view.ts";
import { useSmaller } from "./use-smaller.ts";
import { smallStep } from "./zoom.tsx";

/** The keys that every drawing has: they zoom it, and the arrow keys go to its cards. */
export function useViewKeys(
  seen: Pick<ReturnType<typeof useView>, "fit" | "zoom" | "view">,
  { tabbable, focus }: Pick<ReturnType<typeof useRoving>, "tabbable" | "focus">,
): void {
  const { fit, zoom } = seen;
  const { smaller } = useSmaller(seen);
  usePageKeys("drawingOpen", {
    "drawing.fit": fit,
    "drawing.zoomIn": () => zoom(smallStep),
    "drawing.zoomOut": smaller,
    // On a card the arrow keys go to the next one. From anywhere else they come to the drawing.
    arrows: (event) => {
      if (cardOf(event) === null && tabbable !== undefined) focus(tabbable);
    },
  });
}

/** The keys that change a drawing: at the card with the keyboard, or else at the open one. */
export function useEditKeys(
  hands: Pick<ReturnType<typeof useHands>, "add" | "connectFrom" | "remove" | "say">,
  { canAdd, openId }: { readonly canAdd: boolean; readonly openId: string | null },
): void {
  const at = (event: KeyboardEvent) => cardOf(event) ?? openId;
  usePageKeys(
    "drawingEditable",
    canAdd
      ? {
          "drawing.addAgent": (event) => hands.add("agent", at(event)),
          "drawing.addReviewLoop": (event) => hands.add("review", at(event)),
          "drawing.addCheck": (event) => hands.add("check", at(event)),
          "drawing.connect": (event) => {
            const from = at(event);
            if (from === null) hands.say("Choose the card first from which the arrow goes.");
            else hands.connectFrom(from);
          },
          // Only with the keyboard on it: an open step is not lost to a key that was meant for a word.
          "drawing.removeStep": (event) => {
            const card = cardOf(event);
            if (card !== null) hands.remove(card);
          },
        }
      : {},
  );
}
