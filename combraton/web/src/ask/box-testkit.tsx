// What the tests of the box of a workflow's chat share: a look into it, and the lines of its chat.
import { messageIdsOf } from "@combraton/drawing/workflow-chat";
import { renderToStaticMarkup } from "react-dom/server";

import type { AskLine } from "./ask-chat.ts";
import { useBox } from "./box-store.ts";

type Box = ReturnType<typeof useBox>;

/** Words of the person in the chat. */
export const person = (key: string, text: string): AskLine => ({
  key,
  at: "2026-12-24T10:12:00.000Z",
  who: "person",
  text,
  isWaiting: false,
});

/** The person's words as the chat has them once they arrived. */
export const asked = (questionId: string, text: string): AskLine =>
  person(messageIdsOf("workflow-chat:1", questionId).later, text);

/** What the box of this work has now. */
export function boxOf(workId: string): Box {
  const seen: Box[] = [];
  const Look = () => {
    seen.push(useBox(workId));
    return null;
  };
  renderToStaticMarkup(<Look />);
  return seen[0]!;
}

/** How words are sent when there is no chat yet. */
export const begins = { first: null, after: null };
