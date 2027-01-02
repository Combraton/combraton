import { stepsAfter } from "@combraton/drawing";
import { type KeyboardEvent, useEffect, useEffectEvent, useState } from "react";

import { type Added, canWaitFor, has, type WithStep } from "../edit/canvas-edits.ts";
import type { StepKind } from "../edit/step-edits.ts";
import { cardWidth, type Point, usualHeight } from "./geometry.ts";
import { letGo as besideOthers } from "./kept-apart.ts";
import { type Place, withAdded } from "./moved.ts";
import { moveKey } from "./move-keys.ts";
import { movedWords } from "./moved-words.ts";
import { airApart } from "./places.ts";
import {
  cardItself,
  cardUnder,
  type NewArrow,
  ownPoint,
  type Parts,
  useDragging,
} from "./use-dragging.ts";
import { useGiveUp } from "./use-give-up.ts";
import { cornerOf } from "./use-moved.ts";

/** How a card looks while something is dragged or connected. */
export type CardMark = "dragged" | "can" | "aimed";

// Adds a step and gives its card a place, where the card before it was moved or the ground was hit.
function adding(parts: Parts) {
  const { edits, moved, seen, layout, text, ground } = parts;
  const givePlace = (made: WithStep | null) => {
    if (!made) return;
    const { workflow, stepId } = made;
    const afterId = workflow.steps.find(({ id }) => id === stepId)?.after[0];
    const before = layout.cards.get(afterId ?? "");
    const height = before ? before.bottom - before.top : usualHeight * text;
    moved.change((now) =>
      withAdded(now, { stepId, afterId, height }, stepsAfter(workflow, stepId)),
    );
  };
  const add = (kind: Added, chosen: string | null) => givePlace(edits.add(kind, chosen));
  const addAfter = (stepId: string, kind: StepKind) => givePlace(edits.addAfter(stepId, kind));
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
  return { add, addAfter, dropAgent };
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

// Puts a card down. In a run it hides no other, so it comes to lie beside one that was there.
const puttingDown =
  ({ moved, layout, text }: Pick<Parts, "moved" | "layout" | "text">, isRun: boolean) =>
  (stepId: string, corner: Point): { readonly place: Place; readonly aside: Point } | null => {
    const box = layout.cards.get(stepId);
    if (!box) return null;
    const { x, y } = layout.origin;
    const [left, top] = [corner.x + x, corner.y + y];
    const wanted = {
      left,
      top,
      right: left + box.right - box.left,
      bottom: top + box.bottom - box.top,
    };
    const others = new Map([...layout.cards].filter(([id]) => id !== stepId));
    const lies = isRun ? besideOthers(wanted, others, airApart * text) : wanted;
    const place = moved.put(stepId, cornerOf(lies, layout.origin));
    return place ? { place, aside: { x: lies.left - left, y: lies.top - top } } : null;
  };

// Everything with which the keys let go of a card: Alt comes up, the window loses the keys, or the
// person goes on somewhere else, such as to another card or to the other path.
const lettingGo = ["keyup", "blur", "pointerdown", "focusin"];

function useKeysLetGo(isHeld: boolean, onLetGo: () => void) {
  const hear = useEffectEvent((event: Event) => {
    if (event instanceof KeyboardEvent && event.key !== "Alt") return;
    if (event.type !== "blur" || event.target === window) onLetGo();
  });
  useEffect(() => {
    if (!isHeld) return undefined;
    const ends = new AbortController();
    const listen = { capture: true, signal: ends.signal };
    for (const kind of lettingGo) window.addEventListener(kind, (event) => hear(event), listen);
    return () => ends.abort();
  }, [isHeld]);
}

// Alt is the hand of the keyboard: a card goes with the arrows as long as it is down.
function useMovingByKeys(
  { edits, moved, layout, canMove }: Parts,
  letGo: ReturnType<typeof puttingDown>,
) {
  // What a screen reader hears of the card.
  const [told, setTold] = useState("");
  const [heldId, setHeldId] = useState<string | null>(null);
  const putDown = () => {
    const box = layout.cards.get(heldId ?? "");
    if (heldId === null || !box) return;
    setHeldId(null);
    moved.putBack();
    const down = letGo(heldId, cornerOf(box, layout.origin));
    if (down && (down.aside.x !== 0 || down.aside.y !== 0)) {
      setTold(movedWords(edits.nameOf(heldId), down.aside, down.place));
    }
  };
  // Adjusted while drawing: an agent draws anew, and nothing can be moved meanwhile.
  if (heldId !== null && !canMove) {
    setHeldId(null);
    moved.putBack();
  }
  useKeysLetGo(heldId !== null, putDown);
  const moveBy = (stepId: string, by: Point) => {
    const box = layout.cards.get(stepId);
    if (!box || !canMove) return;
    const { x, y } = cornerOf(box, layout.origin);
    const place = moved.drag(stepId, { x: x + by.x, y: y + by.y });
    setHeldId(stepId);
    if (place) setTold(movedWords(edits.nameOf(stepId), by, place));
  };
  return { moveBy, told };
}

/** Everything a person does with the pointer and the keys right on the drawing. */
export function useHands(
  given: Omit<Parts, "letGo"> & { readonly isRun: boolean },
  focus: (stepId: string) => void,
) {
  const { edits, moved, seen } = given;
  const letGo = puttingDown(given, given.isRun);
  const parts = { ...given, letGo };
  const { moveBy, told } = useMovingByKeys(parts, letGo);
  const added = adding(parts);
  const arrows = useNewArrow(parts, added.dropAgent);
  const { arrow, giveUp } = arrows;
  // One that is dragged is given up with its press.
  useGiveUp(arrow !== null && arrow.to === null, () => {
    giveUp();
    if (arrow) focus(arrow.from);
  });

  const onKeyDown = (event: KeyboardEvent) => {
    const target = event.target as Element;
    if (event.defaultPrevented || !target.matches(cardItself)) return;
    const card = target.closest<HTMLElement>("[data-step]")?.dataset.step;
    const by = moveKey(event);
    if (by !== null && card !== undefined) moveBy(card, by);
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
  const say = (words: string) => edits.onMessage({ words });
  return { ...arrows, ...added, remove: edits.remove, say, onKeyDown, tidy, told };
}
