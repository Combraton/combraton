// A question before something is written: it is frozen while the person reads it, and only what they
// saw is ever done.
import type { RunView } from "@combraton/drawing/views";
import { useState } from "react";

import { asCallError, outcomeUnknown } from "../problems.ts";
import { type Answered, useAnswer } from "../use-answer.ts";
import { useSend } from "../use-send.ts";
import { newsOf } from "./words.ts";

/** Why it was read again, or has to be: the answer was lost, or by now it would do something else. */
export type Notice = "lost" | "notSeen" | null;

/** What a dialog knows about what it sent. */
export interface Asking {
  /** Counts how often it was read, so that each reading starts afresh. */
  readonly looks: number;
  readonly notice: Notice;
  readonly isBusy: boolean;
  /** A refusal of what this reading sent. */
  readonly problem: Answered<never>["problem"];
  /** Sends it once. "notSeen" says that nothing was done, because it is another one by now. */
  readonly send: (ask: () => Promise<"notSeen" | "done">) => void;
  readonly lookAgain: () => void;
}

/** Sends what the person said yes to. While it is under way, nothing may look as if it were stopped. */
export function useAsking(): Asking {
  const sending = useSend();
  const [looks, setLooks] = useState(0);
  const [notice, setNotice] = useState<Notice>(null);
  // A refusal belongs to the list it was sent from, not to one that was read later.
  const [sentFrom, setSentFrom] = useState(0);
  const read = (why: Notice) => {
    setNotice(why);
    setLooks((before) => before + 1);
  };
  const send: Asking["send"] = (ask) => {
    setSentFrom(looks);
    void sending.send(async () => {
      try {
        if ((await ask()) === "notSeen") setNotice("notSeen");
      } catch (error) {
        // Not a refusal: the server may have done it. So say so, and read again what is there now.
        if (asCallError(error).message !== outcomeUnknown().message) throw error;
        read("lost");
      }
    });
  };
  return {
    looks,
    notice,
    isBusy: sending.off && !sending.sent,
    problem: sentFrom === looks ? sending.problem : null,
    send,
    lookAgain: () => read(null),
  };
}

/**
 * One reading of what would be done. News of the run does not change it under the person's hand:
 * `hasMoved` turns the button off until they look again, whatever the run does later.
 */
export function useLook<Value>(
  run: RunView,
  ask: () => Promise<Value>,
): Answered<Value> & { readonly hasMoved: boolean } {
  const answered = useAnswer(ask);
  const [newsAtOpen] = useState(() => newsOf(run));
  const [hasMoved, setMoved] = useState(false);
  const isMoved = hasMoved || newsOf(run) !== newsAtOpen;
  if (isMoved && !hasMoved) setMoved(true);
  return { ...answered, hasMoved: isMoved };
}
