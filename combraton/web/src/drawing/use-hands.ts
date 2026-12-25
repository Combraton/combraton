import { stepsAfter } from "@combraton/drawing";
import { type KeyboardEvent, useState } from "react";

import { type Added, canWaitFor, has } from "../edit/canvas-edits.ts";
import { type Asked, editKey } from "./edit-keys.ts";
import { cardWidth, type Point, usualHeight } from "./geometry.ts";
import { withAdded } from "./moved.ts";
import { movedWords } from "./moved-words.ts";
import { cardUnder, type NewArrow, ownPoint, type Parts, useDragging } from "./use-dragging.ts";
import { useGiveUp } from "./use-give-up.ts";
import { cornerOf } from "./use-moved.ts";

/** How a card looks while something is dragged or connected. */
export type CardMark = "dragged" | "can" | "aimed";

// Adds a step and gives its card a place, where the card before it was moved or the ground was hit.
function adding(parts: Parts) {
  const { edits, moved, seen, layout, text, ground } = parts;
  const add = (kind: Added, chosen: string | null) => {
    const made = edits.add(kind, chosen);
    if (!made) return;
    const { workflow, stepId } = made;
    const afterId = workflow.steps.find(({ id }) => id === stepId)?.after[0];
    const before = layout.cards.get(afterId ?? "");
    const height = before ? before.bottom - before.top : usualHeight * text;
    moved.change((now) =>
      withAdded(now, { stepId, afterId, height }, stepsAfter(workflow, stepId)),
    );
  };
  // Lets an agent go at a point of the screen: on a card, or on the ground, where it stays.
  const dropAgent = (at: Point, from: string | null) => {
    if (!ground.current?.contains(document.elementFromPoint(at.x, at.y))) return;
    seen.hold();
    const card = cardUnder(at);
    if (card !== null) {
      add("agent", card);
      return;
    }
    const { x, y } = ownPoint(parts, at);
    const place = {
      x: Math.round(x - (cardWidth * text) / 2),
      y: Math.round(y - (usualHeight * text) / 2),
      free: true,
    } as const;
    const made = edits.addAgent(from, { ...place, x: place.x / text, y: place.y / text });
    if (made) moved.change((now) => new Map(now).set(made.stepId, place));
  };
  return { add, dropAgent };
}

// An arrow from card to card, drawn with the pointer, with the keys or with two clicks.
function useNewArrow(parts: Parts, dropAgent: (at: Point, from: string) => void) {
  const { edits, moved } = parts;
  const [arrow, setArrow] = useState<NewArrow | null>(null);
  const [aimed, setAimed] = useState<string | null>(null);
  // Adjusted while drawing: an arrow ends with its first step, and with the right to change anything.
  if (arrow && !(edits.workflow && has(edits.workflow, arrow.from))) setArrow(null);
  const connectFrom = (stepId: string) =>
    setArrow((now) => (now?.from === stepId ? null : { from: stepId, to: null }));
  const press = useDragging(parts, {
    onArrow: setArrow,
    onAim: setAimed,
    onGround: dropAgent,
    onHandle: connectFrom,
  });
  const can = arrow && edits.workflow ? canWaitFor(edits.workflow, arrow.from) : null;
  return {
    press,
    arrow,
    /** The steps that the arrow can go to. */
    can,
    connectFrom,
    /** What the round handle of a card shows, and what a click on it does. */
    portOf: (stepId: string) => ({
      isOn: arrow?.from === stepId,
      onConnect: () => connectFrom(stepId),
    }),
    giveUp: () => setArrow(null),
    /** Ends the arrow that was begun with the keys or a click. `false` when there is none. */
    choose: (stepId: string): boolean => {
      if (!arrow) return false;
      setArrow(null);
      edits.connect({ from: arrow.from, to: stepId });
      return true;
    },
    /** Shows the card that something dragged over it would go to. */
    aimAt: (at: Point | null) => setAimed(at && cardUnder(at)),
    markOf: (stepId: string): CardMark | undefined => {
      if (moved.draggedId === stepId) return "dragged";
      if (can && !can.has(stepId)) return undefined;
      return aimed === stepId ? "aimed" : can ? "can" : undefined;
    },
  };
}

/** Everything a person does with the pointer and the keys right on the drawing. */
export function useHands(parts: Parts, focus: (stepId: string) => void) {
  const { edits, moved, seen, layout, openId } = parts;
  const [told, setTold] = useState("");
  const { add, dropAgent } = adding(parts);
  const arrows = useNewArrow(parts, dropAgent);
  const { arrow, connectFrom, giveUp } = arrows;
  // One that is dragged is given up with its press.
  useGiveUp(arrow !== null && arrow.to === null, () => {
    giveUp();
    if (arrow) focus(arrow.from);
  });

  const moveBy = (stepId: string, by: Point) => {
    const box = layout.cards.get(stepId);
    // The one card of a chat stays where it is.
    if (!box || edits.workflow === null) return;
    const { x, y } = cornerOf(box, layout.origin);
    const place = moved.put(stepId, { x: x + by.x, y: y + by.y });
    if (place) setTold(movedWords(edits.nameOf(stepId), by, place));
  };
  const doOnCard = (asked: Asked, card: string) => {
    if (asked === "connect") connectFrom(card);
    else if (asked === "remove") edits.remove(card);
    else if (typeof asked === "object") moveBy(card, asked);
    else add(asked, card);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const target = event.target as Element;
    if (event.defaultPrevented || target.matches("input, textarea, select")) return;
    const card = target.closest<HTMLElement>("[data-step]")?.dataset.step ?? null;
    const asked = editKey(event);
    if (asked === null) return;
    if (card !== null) doOnCard(asked, card);
    else if (asked === "agent" || asked === "review" || asked === "check") add(asked, openId);
    else return;
    event.preventDefault();
  };
  const tidy = () => {
    const act = moved.tidy();
    seen.open();
    edits.onMessage({
      words: "Cards are back in their rows",
      undo: { says: "Undo: put the cards where you had them", act },
    });
  };
  // `told` is what a screen reader hears of a card that was moved with the keys.
  return { ...arrows, add, dropAgent, onKeyDown, tidy, told };
}
