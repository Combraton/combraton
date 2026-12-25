// Which words Escape would lose. They stay, and so does the panel around them.

const typed =
  "textarea, input:not([type='checkbox'], [type='radio'], [type='search']), [contenteditable='true']";

const hasWords = (field: Element): boolean =>
  field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
    ? field.value !== "" && !field.readOnly
    : (field.textContent ?? "").trim() !== "";

/** For the element around fields that are saved letter by letter: closing them loses nothing. */
export const savedAsTyped = { "data-saved-as-typed": "" } as const;

/**
 * Whether closing the panel in `page` would lose words that are not saved or sent. It looks at every
 * field of the panel, because the keyboard can be somewhere else by now.
 */
export const keepsWords = (page: Element): boolean =>
  [...(page.querySelector("aside")?.querySelectorAll(typed) ?? [])].some(
    (field) => hasWords(field) && !field.closest("[data-saved-as-typed]"),
  );
