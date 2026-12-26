// Which words Escape would lose. They stay, and so does the panel around them.

const field = "textarea, input:not([type='checkbox'], [type='radio']), [contenteditable='true']";

const hasWords = (field: Element): boolean =>
  field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
    ? field.value !== "" && !field.readOnly
    : (field.textContent ?? "").trim() !== "";

/** For the element around fields that are saved letter by letter: closing them loses nothing. */
export const savedAsTyped = { "data-saved-as-typed": "" } as const;

/**
 * For the element around what the person changes: whether some of it is not saved now. A change can
 * also leave every field empty, or be no words at all.
 */
export const unsavedMark = (isUnsaved: boolean) =>
  isUnsaved ? ({ "data-unsaved": "" } as const) : savedAsTyped;

const unsavedIn = (page: Element) =>
  [...page.querySelectorAll(field)].filter(
    (one) =>
      hasWords(one) && !one.matches("[type='search']") && !one.closest("[data-saved-as-typed]"),
  );

/**
 * Whether closing the panel in `page` would lose words that are not saved or sent. It looks at every
 * field of the panel, because the keyboard can be somewhere else by now.
 */
export const keepsWords = (page: Element): boolean =>
  unsavedIn(page).some((one) => one.closest("aside"));

// The field with words in which the person writes now.
function writtenIn(): Element | null {
  const now = document.activeElement;
  return now !== null && now.matches(field) && hasWords(now) ? now : null;
}

/** Whether the person writes in a field now, or something in `page` is not saved. */
export const isTyping = (page: Element): boolean =>
  writtenIn() !== null ||
  page.querySelector("[data-unsaved]") !== null ||
  unsavedIn(page).length > 0;

/** Whether the person writes in a field that is not in the panel. */
export const writesBeside = (): boolean => writtenIn()?.closest("aside") === null;
