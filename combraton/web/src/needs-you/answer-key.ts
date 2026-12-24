// The keys 1 to 9 answer the request that has the keyboard, and nothing the person has not turned to.
import type { FocusEvent, KeyboardEvent } from "react";

/**
 * The button a key press means, by the number on it, or `null` for any other key. A key that is
 * held down counts only once.
 */
export function answerNumber({
  key,
  metaKey,
  ctrlKey,
  altKey,
  repeat,
}: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "repeat">): string | null {
  return !repeat && !metaKey && !ctrlKey && !altKey && /^[1-9]$/.test(key) ? key : null;
}

// A card with one request lends it its keys, until something was answered from that card: a second
// press must not answer what comes next. A list never does.
function requestAt(target: Element, surface: HTMLElement): Element | null {
  const own = target.closest("[data-request]");
  if (own !== null) return own;
  if (surface.dataset.answers !== "card" || surface.dataset.answered !== undefined) return null;
  const all = surface.querySelectorAll("[data-request]");
  return all.length === 1 ? (all[0] ?? null) : null;
}

/**
 * Presses that button, on an element marked `data-answers="card"` or `"list"`. While a note is
 * being written there, no key answers.
 */
export function pressAnswerKey(event: KeyboardEvent<HTMLElement>): void {
  const number = answerNumber(event);
  const surface = event.currentTarget;
  if (number === null || surface.querySelector("textarea") !== null) return;
  const request = requestAt(event.target as Element, surface);
  const button = request?.querySelector<HTMLButtonElement>(`[data-answer="${number}"]`);
  if (!button || button.disabled) return;
  event.preventDefault();
  button.click();
}

/**
 * Takes the keyboard off a request that is being answered: to the list, or to the button of the
 * card (`data-after-answer`), never to another request.
 */
export function leaveRequest(request: Element): void {
  const surface = request.closest<HTMLElement>("[data-answers]");
  if (surface === null) return;
  surface.dataset.answered = "";
  (surface.querySelector<HTMLElement>(":scope > [data-after-answer]") ?? surface).focus();
}

/** Forgets that answer once the keyboard has left the card. */
export function forgetAnswer(event: FocusEvent<HTMLElement>): void {
  if (!event.currentTarget.contains(event.relatedTarget)) {
    delete event.currentTarget.dataset.answered;
  }
}
