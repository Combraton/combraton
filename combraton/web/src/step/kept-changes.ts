// What the person changed of what a step was given, and has not sent yet. The tab can be closed and
// opened again, and the page asks before it closes, for as long as it can still be sent. What was too
// late stays to be read.
import { oneLine } from "@combraton/drawing";
import type { BranchedFrom, GivenChange, WorkView } from "@combraton/drawing/views";
import { useEffect, useSyncExternalStore } from "react";

import { type Calls, useCalls } from "../calls.ts";
import type { Who } from "../compare/who-field.tsx";
import { warnBeforeClose } from "../parts/warn-before-close.ts";

/** One part of what a step was given, with what the person did to it. */
export interface Draft {
  readonly part: GivenChange["part"];
  /** The step that handed it on, or the note. */
  readonly id?: string;
  /** What the step was given. */
  readonly was: string;
  /** What the person typed instead. It stays when they remove the part and put it back. */
  readonly text?: string;
  readonly isOff?: boolean;
}

/** The step that the changes are for. */
export interface About {
  readonly workId: string;
  readonly runId: string;
  readonly stepId: string;
  readonly name: string;
}

/** All that is kept for one step: its changed parts, and the note and the agent for the new path. */
export interface Kept {
  readonly drafts: readonly Draft[];
  readonly note: string;
  /** Who does the step this time. `null` is "as before". */
  readonly by: Who | null;
  /** No path can start from this run any more, so it was not sent and never will be. */
  readonly isLate: boolean;
}

const nothing: Kept = { drafts: [], note: "", by: null, isLate: false };

const isTyped = ({ was, text }: Draft) => text !== undefined && text !== was;

/** Whether the part is left out: the person removed it, or left nothing of its text. */
export const isLeftOut = (draft: Draft) =>
  draft.isOff === true || (isTyped(draft) && draft.text?.trim() === "");

/** The changes as the server takes them. A part that says the same as before is none. */
export const changesFrom = (drafts: readonly Draft[]): readonly GivenChange[] =>
  drafts.flatMap((draft): readonly GivenChange[] => {
    const { part, id = "", was, text = was } = draft;
    const isGone = isLeftOut(draft);
    if (!isGone && !isTyped(draft)) return [];
    if (part === "memory") return isGone ? [{ part, memoryId: id, text: was }] : [];
    const now = isGone ? null : text;
    return [part === "handOff" ? { part, stepId: id, text: now } : { part, text: now }];
  });

const isEmpty = ({ drafts, note }: Kept) => changesFrom(drafts).length === 0 && note.trim() === "";

// What the page warns of. Nothing is left to do about what came too late.
function placeOf({ name }: About, now: Kept): string | null {
  if (now.isLate || isEmpty(now)) return null;
  const step = `“${oneLine(name)}”`;
  return changesFrom(now.drafts).length > 0
    ? `Your changes to what ${step} is given`
    : `Your note for ${step}`;
}

// The server words a note from memory anew, so only its id counts.
const keyOfChange = (change: GivenChange) =>
  change.part === "memory"
    ? `memory ${change.memoryId}`
    : JSON.stringify([change.part, change.part === "handOff" ? change.stepId : "", change.text]);

/** The note, or "" when the new path began with it: in this way, from this step. */
export const noteNotSent = (
  { runId, stepId, kind }: Pick<BranchedFrom, "runId" | "stepId" | "kind">,
  note: string,
  began: BranchedFrom | null,
): string => {
  const isThis = began?.runId === runId && began.stepId === stepId && began.kind === kind;
  return isThis && began.note.trim() === note.trim() ? "" : note;
};

/** What the new path did not get. An answer can be lost though the path has started with all of it. */
function notSent({ runId, stepId }: About, now: Kept, began: BranchedFrom | null): Kept {
  const isOurs = began?.kind === "redo" && began.runId === runId && began.stepId === stepId;
  if (!isOurs) return now;
  const sent = new Set((began.changes ?? []).map(keyOfChange));
  const drafts = now.drafts.filter(
    (one) => !changesFrom([one]).some((it) => sent.has(keyOfChange(it))),
  );
  return { ...now, drafts, note: noteNotSent(began, now.note, began) };
}

interface Entry {
  readonly about: About;
  readonly now: Kept;
  readonly place: string | null;
  readonly letGo: (() => void) | null;
}

const keyOf = ({ runId, stepId }: About) => `${runId} ${stepId}`;

// The entries, which are another object after each change, and who hears of it.
function keptEntries() {
  let entries: ReadonlyMap<string, Entry> = new Map();
  const listeners = new Set<() => void>();
  return {
    all: () => entries,
    put: (key: string, entry: Entry | null) => {
      const next = new Map(entries);
      if (entry === null) next.delete(key);
      else next.set(key, entry);
      entries = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

/** Makes the place that keeps the changes of all steps of one server. */
export function keptChanges() {
  const { all, put, subscribe } = keptEntries();
  const drop = (about: About) => {
    const entry = all().get(keyOf(about));
    if (entry === undefined) return;
    entry.letGo?.();
    put(keyOf(about), null);
  };
  const keep = (about: About, now: Kept) => {
    const before = all().get(keyOf(about));
    const place = placeOf(about, now);
    const isSame = before !== undefined && before.place === place;
    const letGo = isSame ? before.letGo : place === null ? null : warnBeforeClose(place);
    if (!isSame) before?.letGo?.();
    put(keyOf(about), { about, now, place, letGo });
  };
  const of = (about: About) => all().get(keyOf(about))?.now ?? nothing;
  return {
    all,
    subscribe,
    of,
    change: (about: About, draft: Draft) => {
      const now = of(about);
      const others = now.drafts.filter(({ part, id }) => part !== draft.part || id !== draft.id);
      keep(about, { ...now, drafts: [...others, draft] });
    },
    write: (about: About, note: string) => keep(about, { ...of(about), note }),
    choose: (about: About, by: Who | null) => keep(about, { ...of(about), by }),
    /** They were sent. */
    drop,
    /**
     * Only the run `openRunId` of this work can still branch. What is kept for another one came too
     * late, but for what the new path `began` with.
     */
    close: (workId: string, openRunId: string | null, began: BranchedFrom | null = null) => {
      for (const { about, now } of all().values()) {
        const isLate = about.runId !== openRunId;
        if (about.workId !== workId || now.isLate === isLate) continue;
        const left = isLate ? notSent(about, now, began) : now;
        if (isEmpty(left)) drop(about);
        else keep(about, { ...left, isLate });
      }
    },
  };
}

// One for each server, for as long as the page is open.
const stores = new WeakMap<Calls, ReturnType<typeof keptChanges>>();

function useStore() {
  const calls = useCalls();
  const store = stores.get(calls) ?? keptChanges();
  stores.set(calls, store);
  return store;
}

/** What is kept for this step, and the ways to change it. */
export function useKeptChanges(about: About) {
  const store = useStore();
  const read = () => store.of(about);
  const kept = useSyncExternalStore(store.subscribe, read, read);
  return {
    ...kept,
    change: (draft: Draft) => store.change(about, draft),
    write: (note: string) => store.write(about, note),
    choose: (by: Who | null) => store.choose(about, by),
    drop: () => store.drop(about),
  };
}

/** What `useKeptChanges` gives, for the parts that show it and send it. */
export type KeptChanges = ReturnType<typeof useKeptChanges>;

/** What is kept for the steps of this run and can still be sent, step by step. */
export function useUnsent(runId: string): readonly Pick<Entry, "about" | "now">[] {
  const store = useStore();
  const entries = useSyncExternalStore(store.subscribe, store.all, store.all);
  return [...entries.values()].filter(
    ({ about, now }) => about.runId === runId && !now.isLate && !isEmpty(now),
  );
}

/** The run that a new path can still start from. At most one can, and none after a merge. */
export const runToBranch = ({ runs }: Pick<WorkView, "runs">) => {
  const [run] = runs;
  const isOpen = runs.length === 1 && run?.mergedAt === null && !run.folderRemoved;
  return isOpen ? run : null;
};

/** For the page of a work: from its new path on, what is kept for the first one came too late. */
export function useCloseChanges(work: WorkView): void {
  const { close } = useStore();
  const { workId } = work;
  const runId = runToBranch(work)?.runId ?? null;
  const began = work.runs[1]?.branchedFrom ?? null;
  useEffect(() => close(workId, runId, began), [close, workId, runId, began]);
}
