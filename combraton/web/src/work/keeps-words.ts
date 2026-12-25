// Which words Escape would lose. They stay, and so does the panel around them.

const typed = "textarea, input:not([type='checkbox'], [type='radio']), [contenteditable='true']";

const hasWords = (field: Element): boolean =>
  field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
    ? field.value !== ""
    : (field.textContent ?? "").trim() !== "";

/** For the element around fields that are saved letter by letter: closing them loses nothing. */
export const savedAsTyped = { "data-saved-as-typed": "" } as const;

/**
 * Whether closing the panel at Escape would lose words that are not saved or sent: those of the
 * field that has the keyboard, or of the form around it.
 */
export function keepsWords(target: Element): boolean {
  if (target.closest("[data-saved-as-typed]")) return false;
  const field = target.closest(typed);
  const fields = target.closest("form")?.querySelectorAll(typed) ?? [];
  return [...(field ? [field] : []), ...fields].some(hasWords);
}
