// In which comment the person is typing. Its field can go away under their hands and stand somewhere
// else, when the change becomes another one. Then the keyboard goes along.
import { type RefObject, useEffect, useState } from "react";

import { useStableCallback } from "../hooks/useStableCallback";

/** Marks the field of a comment that stands above the lines, with the id of the comment. */
export const fieldOf = (draftId: string) => ({ "data-comment-draft": draftId });

const isField = (target: EventTarget | null): target is HTMLTextAreaElement =>
  target instanceof HTMLTextAreaElement;

/** The id of the comment that has the keyboard or lost it with its field, and a way to say so. */
export function useTyping(keys: RefObject<HTMLElement | null>, open: string | null) {
  const [typing, setTyping] = useState<string | null>(null);
  const idOf = useStableCallback((target: EventTarget | null) => {
    if (!isField(target)) return null;
    const isOpen =
      target.closest("[data-diff-comment-annotation]") !== null &&
      keys.current?.parentElement?.contains(target) === true;
    return isOpen ? open : (target.dataset["commentDraft"] ?? null);
  });
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- listens where the keyboard goes, also outside of the change
  useEffect(() => {
    const onFocus = ({ target }: FocusEvent) => setTyping(idOf(target));
    const onBlur = ({ target }: FocusEvent) => {
      // Another window has the keyboard, and this field gets it back.
      if (!isField(target) || document.activeElement === target) return;
      // The field did not lose the keyboard to anything when it was taken away itself.
      queueMicrotask(() => {
        if (target.isConnected && document.activeElement === document.body) setTyping(null);
      });
    };
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", onBlur);
    return () => {
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", onBlur);
    };
  }, [idOf]);
  return { typing, setTyping };
}
