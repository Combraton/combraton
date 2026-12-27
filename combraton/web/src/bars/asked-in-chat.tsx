import { useCallback } from "react";

import { useCalls } from "../calls.ts";
import { useAnswer } from "../use-answer.ts";
import { nothingAsked, type PlainChat } from "../work/plain-chat.ts";

function Asked({ chatId, askedAt }: Pick<PlainChat, "chatId" | "askedAt">) {
  const { chatGoal } = useCalls();
  const ask = useCallback(() => chatGoal({ chatId }), [chatGoal, chatId]);
  const { value, problem } = useAnswer(ask, askedAt ?? "");
  if (value === null && problem === null) {
    return <p className="text-muted-foreground">Reading the chat…</p>;
  }
  const goal = value?.goal ?? null;
  return (
    <p className="whitespace-pre-wrap">{goal ?? "What you asked in the chat could not be read."}</p>
  );
}

/** What the person asked for in a normal chat: the goal that a drawing of it would get. */
export function AskedInChat({
  chatId,
  askedAt,
  state,
}: Pick<PlainChat, "chatId" | "askedAt" | "state">) {
  return state === "waiting" ? <p>{nothingAsked}</p> : <Asked chatId={chatId} askedAt={askedAt} />;
}
