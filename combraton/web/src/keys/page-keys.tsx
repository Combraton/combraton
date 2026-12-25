// The keys of our pages. Whatever is on the screen says what its keys do, and one listener hears them.
import type { KeyName, KeyPlace } from "@combraton/drawing/keys";
import { createContext, type ReactNode, use, useEffect, useEffectEvent, useState } from "react";

import { useHost } from "../host.ts";

type Act = (event: KeyboardEvent) => void;

/** What the keys do. "arrows" are the four arrow keys while nothing else has the keyboard. */
export type KeyActs = Readonly<Partial<Record<KeyName | "arrows", Act | undefined>>>;

interface OnScreen {
  readonly place: KeyPlace;
  readonly acts: () => KeyActs;
}

const PageKeysContext = createContext<Set<OnScreen> | null>(null);

const arrows = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
// These go on while they are held down. Everything else happens once.
const heldKeys: readonly (KeyName | "arrows")[] = ["drawing.zoomIn", "drawing.zoomOut"];

const typed =
  "textarea, select, input:not([type='checkbox'], [type='radio']), [role='textbox'], [contenteditable]:not([contenteditable='false'])";
// What moves with the arrow keys itself, or scrolls with them.
const usesArrows = "aside, [role='radiogroup'], [role='tablist'], [role='slider'], [role='log']";

const targetOf = (event: KeyboardEvent): Element | null => {
  const [target] = event.composedPath();
  return target instanceof Element ? target : null;
};

function isArrow(event: KeyboardEvent, target: Element | null): boolean {
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return false;
  if (!arrows.includes(event.key)) return false;
  if (target === null || target === document.body) return true;
  return target.closest("main, header") !== null && target.closest(usesArrows) === null;
}

/** The card of the drawing that has the keyboard, or `null`. */
export const cardOf = (event: KeyboardEvent): string | null =>
  targetOf(event)?.closest<HTMLElement>("[data-step]")?.dataset.step ?? null;

/**
 * Hears the keys for everything inside. No key acts while the person writes, or while a menu or a
 * window lies over the page.
 */
export function PageKeys({ children }: { readonly children: ReactNode }) {
  const { keys, isCovered } = useHost();
  const [onScreen] = useState(() => new Set<OnScreen>());
  const pressed = useEffectEvent((event: KeyboardEvent) => {
    const target = targetOf(event);
    if (event.defaultPrevented || event.isComposing || target?.closest(typed)) return;
    const all = [...onScreen];
    const name =
      keys.nameOf(
        event,
        all.map(({ place }) => place),
      ) ?? (isArrow(event, target) ? "arrows" : null);
    if (name === null || (event.repeat && !heldKeys.includes(name))) return;
    if (isCovered() || document.querySelector("dialog:modal")) return;
    const act = all.map(({ acts }) => acts()[name]).find((one) => one !== undefined);
    if (act === undefined) return;
    event.preventDefault();
    act(event);
  });
  useEffect(() => {
    window.addEventListener("keydown", pressed);
    return () => window.removeEventListener("keydown", pressed);
  }, []);
  return <PageKeysContext value={onScreen}>{children}</PageKeysContext>;
}

/** Says what keys do while this is on the screen. Above a chat, whose message box takes them, nothing. */
export function usePageKeys(place: KeyPlace, acts: KeyActs): void {
  const onScreen = use(PageKeysContext);
  const now = useEffectEvent(() => acts);
  useEffect(() => {
    const one: OnScreen = { place, acts: () => now() };
    onScreen?.add(one);
    return () => void onScreen?.delete(one);
  }, [onScreen, place]);
}

/** The words after the name of a button that say its key, such as " (A)". Empty where no key works. */
export function useKeyHint(): (name: KeyName) => string {
  const works = use(PageKeysContext) !== null;
  const { keys } = useHost();
  return (name) => {
    const caps = works ? keys.capsOf(name)[0] : undefined;
    return caps === undefined ? "" : ` (${caps.join(" ")})`;
  };
}
