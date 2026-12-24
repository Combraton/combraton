// The keys 1 to 9 answer the request that has the keyboard, or else the first one on screen.
import type { KeyboardEvent } from "react";

/** The button a key press means, by the number on it, or `null` for any other key. */
export function answerNumber({
  key,
  metaKey,
  ctrlKey,
  altKey,
}: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey">): string | null {
  return !metaKey && !ctrlKey && !altKey && /^[1-9]$/.test(key) ? key : null;
}

/** Presses that button. Keys typed into a note are left alone. */
export function pressAnswerKey(event: KeyboardEvent<HTMLElement>): void {
  const number = answerNumber(event);
  const target = event.target as Element;
  if (number === null || target.matches("textarea, input")) return;
  const request =
    target.closest("[data-request]") ?? event.currentTarget.querySelector("[data-request]");
  const button = request?.querySelector<HTMLButtonElement>(`[data-answer="${number}"]`);
  if (!button || button.disabled) return;
  event.preventDefault();
  button.click();
}
