// What is typed in the chat of a step goes into its message box, as in the app's own chat.
import type { Host } from "@combraton/web";

import { shouldTypeToFocusComposer } from "../components/chat/composerFocusRedirect";

/** Gives the keyboard to the end of the message box. The browser then puts the letter there. */
export const typeIntoChat: Host["typeIntoChat"] = (event, chat) => {
  if (!shouldTypeToFocusComposer(event)) return;
  const box = chat.querySelector<HTMLElement>(
    '[data-testid="composer-editor"][contenteditable="true"]',
  );
  if (box === null) return;
  box.focus();
  const selection = box.ownerDocument.getSelection();
  selection?.selectAllChildren(box);
  selection?.collapseToEnd();
};
