// What the person has typed for a request that is still open. The same request can stand in several
// places, and each of them can go away while the person writes: a filter builds the log anew.
import { oneLine } from "@combraton/drawing";
import type { OpenRequest } from "@combraton/drawing/views";
import { useSyncExternalStore } from "react";

import { type Calls, useCalls } from "../calls.ts";
import { warnBeforeClose } from "../parts/warn-before-close.ts";
import { allWorkStore } from "../use-all-work.ts";

/** A note for the step before the question, or an answer of the person's own. */
type Kind = "note" | "answer";
type About = Pick<OpenRequest, "requestId" | "title">;

/**
 * Asks before the page goes, as long as words are kept that are not sent, also where no place shows
 * their request. The rows of all work say when nobody asks it any more.
 */
function createWarnings(calls: Calls) {
  const held = new Map<string, { requestId: string; wasOpen: boolean; letGo: () => void }>();
  const rows = allWorkStore(calls);
  let stop: (() => void) | null = null;
  const release = (key: string) => {
    held.get(key)?.letGo();
    held.delete(key);
    if (held.size > 0) return;
    stop?.();
    stop = null;
  };
  const look = () => {
    const open = new Set(rows.read().state.flatMap(({ requestIds }) => requestIds));
    for (const [key, one] of held) {
      // The rows can hear of a new request later than its card.
      if (open.has(one.requestId)) one.wasOpen = true;
      else if (one.wasOpen) release(key);
    }
  };
  const hold = (key: string, kind: Kind, { requestId, title }: About) => {
    if (held.has(key)) return;
    const letGo = warnBeforeClose(`Your ${kind} to “${oneLine(title)}”`);
    held.set(key, { requestId, wasOpen: false, letGo });
    stop ??= rows.subscribe(look);
    look();
  };
  return { hold, release };
}

function createNotes(calls: Calls) {
  const notes = new Map<string, string>();
  const listeners = new Set<() => void>();
  const warnings = createWarnings(calls);
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    of: (key: string) => notes.get(key) ?? null,
    keep: (key: string, kind: Kind, about: About, words: string | null) => {
      if (words === null) notes.delete(key);
      else notes.set(key, words);
      if ((words ?? "").trim() === "") warnings.release(key);
      else warnings.hold(key, kind, about);
      for (const listener of listeners) listener();
    },
  };
}

// One for each server, for as long as the page is open.
const notesOf = new WeakMap<Calls, ReturnType<typeof createNotes>>();

/** The words for one request, `null` while nobody writes any, and how to change them. */
export function useKeptNote(about: About, kind: Kind) {
  const calls = useCalls();
  const notes = notesOf.get(calls) ?? createNotes(calls);
  notesOf.set(calls, notes);
  const key = `${about.requestId} ${kind}`;
  const read = () => notes.of(key);
  const words = useSyncExternalStore(notes.subscribe, read, read);
  return [words, (next: string | null) => notes.keep(key, kind, about, next)] as const;
}
