// The places in the log at which lines are not loaded, and how they are asked for.
import type { EnvironmentId } from "@combraton-base/contracts";
import { LinesHeldBack, NoLinesYet } from "@combraton/web";
import { useEffect, useState } from "react";

import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import type { ClosedRow, HeldRow } from "./logRows";

/** Stands for a chat that is not loaded. While it is in sight, its chat is wanted. */
export function ClosedChat({
  row: { chat, state },
  onSight,
}: {
  readonly row: ClosedRow;
  /** Always the same function. */
  readonly onSight: (chatId: string, isInSight: boolean) => void;
}) {
  const { chatId, name } = chat;
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- the list draws only what is in sight, so being drawn is what asks for the chat
  useEffect(() => {
    onSight(chatId, true);
    return () => onSight(chatId, false);
  }, [chatId, onSight]);
  return <NoLinesYet name={name} state={state} />;
}

// So many lines the server sends at once.
const page = 150;

/** Says how many lines the server holds back here, and gets the next of them. */
export function HeldLines({
  environmentId,
  row: { chat, count, ask },
}: {
  readonly environmentId: EnvironmentId;
  readonly row: HeldRow;
}) {
  const load = useAtomCommand(threadEnvironment.loadEarlierHistory, {
    label: "load more lines of a step",
    reportFailure: false,
  });
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const more = async () => {
    setState("busy");
    const answer = await load({ environmentId, input: ask });
    const isFine = answer._tag === "Success" && answer.value._tag !== "error";
    setState(isFine ? "idle" : "failed");
  };
  return <LinesHeldBack {...{ count, page, state }} name={chat.name} onMore={() => void more()} />;
}
