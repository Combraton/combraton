// The app's card with the details of a chat stands at the top right of the page of the chat, where our
// row has a button. The row says how high it is, so that the card stands below it.
import { useLayoutEffect, useState } from "react";

import { useChatCanvas } from "../components/chat/ChatCanvasContext";
import { observeResize } from "../lib/observeResize";

/** A ref for the row over the page of a chat. A chat without a row has the card at its top. */
export function useRowOverCanvas() {
  const measureHead = useChatCanvas()?.measureHead;
  const [row, setRow] = useState<HTMLElement | null>(null);
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- tells the canvas the height of the row, which wraps on a narrow page
  useLayoutEffect(() => {
    if (row === null || measureHead === undefined) return;
    const tell = () => measureHead(row.offsetHeight);
    tell();
    const stop = observeResize(row, tell);
    return () => {
      stop();
      measureHead(0);
    };
  }, [row, measureHead]);
  return setRow;
}
