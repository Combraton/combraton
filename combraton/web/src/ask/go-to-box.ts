/** Put on the field of the box, so that a press somewhere else can lead there. */
export const askField = { "data-ask": "" } as const;

/** Gives the keyboard to the box of the chat about a whole workflow, behind the words in it. */
export function goToBox(): void {
  // The words that were just written into it come with the next picture.
  requestAnimationFrame(() => {
    const field = document.querySelector<HTMLTextAreaElement>("textarea[data-ask]");
    field?.focus();
    field?.setSelectionRange(field.value.length, field.value.length);
  });
}
