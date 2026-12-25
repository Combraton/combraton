// What the person changed of what a step was given, and has not sent yet. The tab can be closed and
// opened again, and the page asks before it closes, for as long as it is not sent.
import { oneLine } from "@combraton/drawing";
import type { GivenChange, WorkView } from "@combraton/drawing/views";
import { useEffect, useSyncExternalStore } from "react";

import { type Calls, useCalls } from "../calls.ts";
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

/** All that is kept for one step: its changed parts, and the note for the new path. */
export interface Kept {
  readonly drafts: readonly Draft[];
  readonly note: string;
}

const nothing: Kept = { drafts: [], note: "" };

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

/** Makes the place that keeps the changes of all steps of one server. */
export function keptChanges() {
  const kept = new Map<string, { readonly about: About; now: Kept; letGo: (() => void) | null }>();
  const listeners = new Set<() => void>();
  const keyOf = ({ runId, stepId }: About) => `${runId} ${stepId}`;
  const tell = () => listeners.forEach((listener) => listener());
  const drop = (key: string) => {
    kept.get(key)?.letGo?.();
    kept.delete(key);
  };
  const keep = (about: About, now: Kept) => {
    const key = keyOf(about);
    const isEmpty = changesFrom(now.drafts).length === 0 && now.note.trim() === "";
    const letGo = kept.get(key)?.letGo ?? null;
    if (isEmpty) letGo?.();
    const place = `Your changes to what “${oneLine(about.name)}” is given`;
    kept.set(key, { about, now, letGo: isEmpty ? null : (letGo ?? warnBeforeClose(place)) });
    tell();
  };
  const of = (about: About) => kept.get(keyOf(about))?.now ?? nothing;
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    of,
    change: (about: About, draft: Draft) => {
      const now = of(about);
      const others = now.drafts.filter(({ part, id }) => part !== draft.part || id !== draft.id);
      keep(about, { ...now, drafts: [...others, draft] });
    },
    write: (about: About, note: string) => keep(about, { ...of(about), note }),
    /** They were sent. */
    drop: (about: About) => {
      drop(keyOf(about));
      tell();
    },
    /** Forgets what can never be sent: all of this work, but for the run that can still branch. */
    forget: (workId: string, openRunId: string | null) => {
      const gone = [...kept].filter(
        ([, { about }]) => about.workId === workId && about.runId !== openRunId,
      );
      for (const [key] of gone) drop(key);
      if (gone.length > 0) tell();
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
    drop: () => store.drop(about),
  };
}

/** The run that a new path can still start from. At most one can, and none after a merge. */
export const runToBranch = ({ runs }: Pick<WorkView, "runs">) => {
  const [run] = runs;
  const isOpen = runs.length === 1 && run?.mergedAt === null && !run.folderRemoved;
  return isOpen ? run : null;
};

/** For the page of a work: forgets the changes that can never be sent, so that nothing warns of them. */
export function useForgetChanges(work: WorkView): void {
  const { forget } = useStore();
  const { workId } = work;
  const runId = runToBranch(work)?.runId ?? null;
  useEffect(() => forget(workId, runId), [forget, workId, runId]);
}
