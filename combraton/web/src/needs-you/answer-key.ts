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

// A card with one request lends it its keys, but only that one: a press must never answer what has
// taken its place. A list lends nothing.
function requestAt(target: Element, surface: HTMLElement): Element | null {
  const own = target.closest("[data-request]");
  if (own !== null) return own;
  if (surface.dataset.answers !== "card") return null;
  const [only, second] = surface.querySelectorAll<HTMLElement>("[data-request]");
  if (only === undefined || second !== undefined) return null;
  const had = surface.dataset.had;
  return had === undefined || had === only.dataset.request ? only : null;
}

// A note, or an answer in own words.
const written = "textarea, [data-own-words]";

// Presses that button. While something is being written there, no key answers.
function pressAnswerKey(event: KeyboardEvent<HTMLElement>): void {
  const number = answerNumber(event);
  const surface = event.currentTarget;
  if (number === null || surface.querySelector(written) !== null) return;
  const request = requestAt(event.target as Element, surface);
  const button = request?.querySelector<HTMLButtonElement>(`[data-answer="${number}"]`);
  if (!button || button.disabled) return;
  event.preventDefault();
  button.click();
}

// Which request the card had when the keyboard came to it, if it had one.
function rememberRequest({ currentTarget }: FocusEvent<HTMLElement>): void {
  const id = currentTarget.querySelector<HTMLElement>("[data-request]")?.dataset.request;
  if (currentTarget.dataset.had === undefined && id !== undefined) currentTarget.dataset.had = id;
}

// Forgotten once the keyboard has left.
function forgetRequest({ currentTarget, relatedTarget }: FocusEvent<HTMLElement>): void {
  if (!currentTarget.contains(relatedTarget)) delete currentTarget.dataset.had;
}

/** What makes an element answer to the number keys: a card, or the list of all that waits. */
export const answering = (kind: "card" | "list") => ({
  "data-answers": kind,
  onKeyDown: pressAnswerKey,
  onFocus: rememberRequest,
  onBlur: forgetRequest,
});

/**
 * Takes the keyboard off a request that is being answered: to the list, or to the button of the
 * card (`data-after-answer`), never to another request.
 */
export function leaveRequest(request: HTMLElement): void {
  const surface = request.closest<HTMLElement>("[data-answers]");
  if (surface === null) return;
  surface.dataset.had = request.dataset.request;
  (surface.querySelector<HTMLElement>(":scope > [data-after-answer]") ?? surface).focus();
}
