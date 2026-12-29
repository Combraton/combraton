// oxlint-disable effecttsgo/global-date -- a clock on screen, with no Effect runtime
// Asks the server again when there is news, one question after the other, and keeps the last answer.
import type { CallError } from "@combraton/drawing/views";
import { use, useEffect, useRef, useSyncExternalStore } from "react";

import { ConnectedContext } from "../calls.ts";
import { asCallError } from "../problems.ts";

/** What is known now. `value` is the last answer, also while a new one is on its way or failed. */
export interface Followed<Value> {
  readonly value: Value | null;
  readonly problem: CallError | null;
  readonly isAsking: boolean;
  /** When `value` came, by the clock of the page. */
  readonly at: number;
}

/** One question to the server, for all parts of the page that show its answer. */
export interface Follower<Value> {
  readonly now: () => Followed<Value>;
  readonly hear: (listener: () => void) => () => void;
  /** Asks, unless this news is known already. While an answer is on its way, it waits for that. */
  readonly want: (news: string) => void;
  /** Asks once more without any news. */
  readonly again: () => void;
}

/** Makes one. Nothing is asked before somebody wants it. */
export function follower<Value>(question: () => Promise<Value>): Follower<Value> {
  let now: Followed<Value> = { value: null, problem: null, isAsking: false, at: 0 };
  let [wanted, asked] = ["", ""];
  let times = 0;
  const listeners = new Set<() => void>();
  const tell = (change: Partial<Followed<Value>>) => {
    now = { ...now, ...change };
    for (const listener of listeners) listener();
  };
  const ask = async () => {
    // An answer can take most of a minute. News that comes meanwhile is one question after it.
    while (!now.isAsking && wanted !== asked) {
      asked = wanted;
      tell({ isAsking: true });
      const answer = await question().then(
        (value) => ({ value, problem: null, at: Date.now() }),
        (error: unknown) => ({ problem: asCallError(error) }),
      );
      tell({ ...answer, isAsking: false });
    }
  };
  let news = "";
  const wants = () => {
    wanted = `${times} ${news}`;
    void ask();
  };
  return {
    now: () => now,
    hear: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    want: (next) => {
      news = next;
      wants();
    },
    again: () => {
      // The answer on its way is as new as another one would be.
      if (now.isAsking) return;
      times += 1;
      wants();
    },
  };
}

const onSeen = (listener: () => void) => {
  document.addEventListener("visibilitychange", listener);
  return () => document.removeEventListener("visibilitychange", listener);
};
const isSeenNow = () => document.visibilityState === "visible";

/** Whether the person can see the page now, and not another tab or window over it. */
export const useIsSeen = (): boolean => useSyncExternalStore(onSeen, isSeenNow, () => false);

/**
 * The answer as it is now. It is asked for again with other `news`, only while the person can see the
 * page, and after a problem when the connection is back. The problem can come only after that, when a
 * question was lost with the connection.
 */
export function useFollowed<Value>(of: Follower<Value>, news: string): Followed<Value> {
  const now = useSyncExternalStore(of.hear, of.now, of.now);
  const isSeen = useIsSeen();
  const isConnected = use(ConnectedContext);
  const { problem } = now;
  // A problem that is there already when the page looks may be from a lost connection too.
  const wasLost = useRef(problem !== null);
  useEffect(() => {
    if (isSeen) of.want(news);
  }, [of, isSeen, news]);
  useEffect(() => {
    if (!isConnected) wasLost.current = true;
    else if (wasLost.current && problem !== null) {
      wasLost.current = false;
      of.again();
    }
  }, [of, isConnected, problem]);
  return now;
}
