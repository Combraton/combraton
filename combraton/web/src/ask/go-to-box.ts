/** Put on the field of the box, so that a press somewhere else can lead there. */
export const askField = { "data-ask": "" } as const;

// The words that were just written into it come with the next picture, and the box itself can come with a
// page that opens only now. It is waited for during so many pictures, about a second.
function onceThere(pictures: number) {
  requestAnimationFrame(() => {
    const field = document.querySelector<HTMLTextAreaElement>("textarea[data-ask]");
    if (field === null) {
      if (pictures > 0) onceThere(pictures - 1);
      return;
    }
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  });
}

/** Gives the keyboard to the box of the chat about a whole workflow, behind the words in it. */
export const goToBox = (): void => onceThere(60);
