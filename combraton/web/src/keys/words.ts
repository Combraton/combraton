// Letters that belong to words. They are no keys of ours, also when their field has just gone.

const field =
  "textarea, select, input:not([type='checkbox'], [type='radio']), [role='textbox'], [contenteditable]:not([contenteditable='false'])";

/** For the element around a chat beside the page. No key of ours acts in it without Cmd or Ctrl. */
export const chatBeside = { "data-chat-beside": "" } as const;

/** The element that a key was pressed in. */
export const targetOf = (event: KeyboardEvent): Element | null => {
  const [target] = event.composedPath();
  return target instanceof Element ? target : null;
};

const isChord = ({ metaKey, ctrlKey }: KeyboardEvent) => metaKey || ctrlKey;

/** Whether the key was pressed where the person writes. */
export const isWriting = (event: KeyboardEvent): boolean => {
  const target = targetOf(event);
  if (target?.closest(field)) return true;
  return !isChord(event) && target?.closest("[data-chat-beside]") != null;
};

const pauseAfterWord = 1000;

const isGone = (one: Element) => !one.isConnected || one.matches(":disabled");

/** Knows the last field that was written in, to tell a key of ours from the rest of a word. */
export function watchWords() {
  let last: { readonly field: Element; readonly at: number } | null = null;
  const goesOn = (event: KeyboardEvent): boolean =>
    last !== null &&
    !isChord(event) &&
    isGone(last.field) &&
    event.timeStamp - last.at < pauseAfterWord;
  const noteKey = (event: KeyboardEvent) => {
    const at = event.timeStamp;
    const written = targetOf(event)?.closest(field);
    if (event.key === "Tab" || event.key === "Escape") last = null;
    else if (written) last = { field: written, at };
    else if (last !== null && goesOn(event)) last = { ...last, at };
  };
  return {
    /** Whether the key goes on with a word whose field has gone, within a second of its last key. */
    goesOn,
    /** Listens until the returned function is called. */
    start: () => {
      const listening = new AbortController();
      const first = { capture: true, signal: listening.signal };
      window.addEventListener("keydown", noteKey, first);
      window.addEventListener("pointerdown", () => void (last = null), first);
      return () => listening.abort();
    },
  };
}
