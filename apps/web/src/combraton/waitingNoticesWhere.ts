// Where the person is when a message about work may be due. A chat in a window of its own counts:
// it is what they look at, also while the main window is closed.
import type { ScopedThreadRef } from "@combraton-base/contracts";

import type { Where } from "./noticeBoard";

/** The part of a pop-out's window that says whether the person is in it. */
export interface PopoutSeen {
  readonly threadRef: ScopedThreadRef;
  readonly window: { readonly document: Pick<Document, "hasFocus"> };
}

/** In front, and on which page: that of the focused pop-out, or else of the main window. */
export function whereThePersonIs(
  main: Pick<Document, "visibilityState" | "hasFocus">,
  route: Where["page"],
  popouts: readonly PopoutSeen[],
): Where {
  const popout = popouts.find(({ window }) => window.document.hasFocus());
  if (popout) return { inFront: true, page: popout.threadRef };
  return { inFront: main.visibilityState === "visible" && main.hasFocus(), page: route };
}
