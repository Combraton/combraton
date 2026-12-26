// The line in a step's chat that says how many notes its agent got from the memory of the project. The
// server knows what each round of a step was told, word for word, and the line stands below exactly that
// message of the app.
import type { ScopedThreadRef } from "@combraton-base/contracts";
import type { GivenMemory, StepDetails, WorkView } from "@combraton/drawing/views";
import { type Calls, GivenLine } from "@combraton/web";
import { createContext, type ReactNode, use, useEffect, useState } from "react";

import { TimelineRowCtx } from "../components/chat/timelineRowContext";
import type { ChatMessage } from "../types";
import { callsFor } from "./calls";
import { useChatNews } from "./chatNews";

/** The notes by the message that brought them. */
type Given = ReadonlyMap<string, readonly GivenMemory[]>;
type Known = Map<string, StepDetails>;

const none: Given = new Map();
const GivenContext = createContext(none);

function workNow(calls: Calls, workId: string): Promise<WorkView> {
  let stop = () => undefined as void;
  return new Promise<WorkView>((resolve, reject) => {
    stop = calls.watchWork(
      { workId },
      (update) => (update.type === "whole" ? resolve(update.work) : undefined),
      reject,
    );
  }).finally(() => stop());
}

// What a round was told does not change any more, so each is asked for once.
async function givenIn(calls: Calls, workId: string, chatId: string, known: Known): Promise<Given> {
  const { runs } = await workNow(calls, workId);
  const rounds = runs.flatMap(({ runId, steps }) =>
    steps
      .filter((step) => step.chatId === chatId && !step.reused)
      .flatMap(({ stepId, round }) =>
        Array.from({ length: round }, (_, index) => ({ runId, stepId, round: index + 1 })),
      ),
  );
  const all = rounds.map(async (round) => {
    const key = JSON.stringify(round);
    const details = known.get(key) ?? (await calls.stepDetails(round));
    if (details.brief !== null) known.set(key, details);
    return details;
  });
  const told = (await Promise.allSettled(all)).flatMap((one) =>
    one.status === "fulfilled" && one.value.brief !== null
      ? [[one.value.brief, one.value.memoryGiven] as const]
      : [],
  );
  return new Map(told);
}

function useGiven(threadRef: ScopedThreadRef | null): Given {
  const chat = useChatNews(threadRef);
  const { environmentId, chatId = "", workId, news } = chat ?? {};
  const [known] = useState((): Known => new Map());
  const [found, setFound] = useState({ chatId, given: none });
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- asks the server, and takes no answer for a chat that was left
  useEffect(() => {
    if (environmentId === undefined || workId === undefined || news === undefined) return;
    let isWanted = true;
    givenIn(callsFor(environmentId), workId, chatId, known).then(
      (given) => {
        if (isWanted) setFound({ chatId, given });
      },
      // Rather no line than a false one.
      () => undefined,
    );
    return () => {
      isWanted = false;
    };
  }, [environmentId, workId, chatId, news, known]);
  return found.chatId === chatId ? found.given : none;
}

/** Finds what the agent of a step's chat was given, for the messages below it. */
export function GivenOfChat({
  threadRef,
  isShown,
  children,
}: {
  readonly threadRef: ScopedThreadRef | null;
  /** False while only some lines of the chat are asked for. */
  readonly isShown: boolean;
  readonly children: ReactNode;
}) {
  const given = useGiven(threadRef);
  return <GivenContext value={isShown ? given : none}>{children}</GivenContext>;
}

/** Stands below the message with which a step began, and is nothing below any other. */
export function GivenBelow({
  message,
  rowId,
}: {
  readonly message: ChatMessage;
  /** The row of the message in the timeline. */
  readonly rowId: string;
}) {
  const { onToggleWorkEntry } = use(TimelineRowCtx);
  const notes = use(GivenContext).get(message.text);
  if (!notes || message.createdBy === "user") return null;
  return <GivenLine notes={notes} onToggle={() => onToggleWorkEntry(rowId)} />;
}
