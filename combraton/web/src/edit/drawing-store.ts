// Keeps the edits of one drawing: each is saved at once, can be undone, and never overwrites another's.
import { describeChange, type Workflow } from "@combraton/drawing";
import type { CallError } from "@combraton/drawing/views";
import * as Equal from "effect/Equal";

import { asCallError } from "../problems.ts";

/** A drawing with the person's answers in its blanks: what an edit changes. */
export interface Drawing {
  readonly workflow: Workflow;
  readonly values: Readonly<Record<string, string>>;
}

/** One change. It can be made again on a newer drawing. */
export type Edit = (drawing: Drawing) => Drawing;

/** A change that was not saved because the drawing had been changed elsewhere. */
export interface Refused {
  readonly problem: CallError;
  /** What the person typed last, so that it is not lost. */
  readonly typed: string | null;
  readonly edits: readonly Edit[];
}

/** What a screen shows of the edits. */
export interface Edits {
  /** What the page shows while the server does not have it yet, or `null`. */
  readonly local: Drawing | null;
  readonly past: readonly Drawing[];
  readonly future: readonly Drawing[];
  /** What is different since the last change, in one sentence. */
  readonly said: string | null;
  /** Somebody else changed the drawing that is shown now. */
  readonly elsewhere: boolean;
  readonly refused: Refused | null;
  /** The last change is not saved, for example because the connection is lost. */
  readonly failed: CallError | null;
  readonly saving: boolean;
}

/** Saves a drawing. `basedOn` is what the server had when the edit began. */
export type Save = (basedOn: Workflow, next: Drawing) => Promise<unknown>;

const nothing: Edits = {
  local: null,
  past: [],
  future: [],
  said: null,
  elsewhere: false,
  refused: null,
  failed: null,
  saving: false,
};

/** One sentence about the step from one drawing to the next. */
function sentenceOf(before: Drawing, after: Drawing): string {
  const said = describeChange(before.workflow, after.workflow);
  if (said !== null) return said;
  if (Equal.equals(before, after)) return "It is as it was.";
  return "Saved. The same will happen as before.";
}

/** How one change is kept. */
export interface ChangeOptions {
  /** Changes with the same key in a row are undone together, such as the letters of one field. */
  readonly key?: string;
  /** The words the person typed, to give back when the change is refused. */
  readonly typed?: string;
}

/** The edits of one drawing. `see` gives it each drawing that the server sends. */
export class DrawingStore {
  #save: Save;
  #now = nothing;
  #listeners = new Set<() => void>();
  // The server's latest drawing, what a save is based on, and what it had before our saves.
  #view: Drawing | null = null;
  #base: Drawing | null = null;
  #stale: Drawing[] = [];
  #unsaved: { readonly edit: Edit; readonly typed: string | null }[] = [];
  #key: string | null = null;
  /** A change in words was asked for, so the next new drawing is no surprise. */
  expectsAnother = false;

  constructor(save: Save, said: string | null = null) {
    this.#save = save;
    this.#now = { ...nothing, said };
  }

  read = (): Edits => this.#now;

  subscribe = (onChange: () => void) => {
    this.#listeners.add(onChange);
    return () => void this.#listeners.delete(onChange);
  };

  #set(change: Partial<Edits>) {
    this.#now = { ...this.#now, ...change };
    for (const listener of this.#listeners) listener();
  }

  see(view: Drawing) {
    this.#view = view;
    this.#base ??= view;
    if (!this.#now.saving && this.#unsaved.length === 0) this.#compare(view);
  }

  // Sorts out whether the server's drawing is ours, an old one or somebody else's.
  #compare(view: Drawing) {
    if (this.#base && Equal.equals(view, this.#base)) {
      this.#stale = [];
      if (this.#now.local) this.#set({ local: null });
      return;
    }
    if (this.#stale.some((one) => Equal.equals(one, view))) return;
    const surprise = !this.expectsAnother;
    this.expectsAnother = false;
    this.#forget(view);
    this.#set({ ...nothing, elsewhere: surprise, refused: this.#now.refused });
  }

  #forget(view: Drawing | null) {
    this.#base = view;
    this.#stale = [];
    this.#unsaved = [];
    this.#key = null;
  }

  change(edit: Edit, { key, typed }: ChangeOptions = {}) {
    const current = this.#now.local ?? this.#view;
    if (!current) return;
    const next = edit(current);
    if (Equal.equals(next, current)) return;
    const together = key !== undefined && key === this.#key;
    const past = together ? this.#now.past : [...this.#now.past, current];
    this.#key = key ?? null;
    this.#unsaved.push({ edit, typed: typed ?? null });
    const said = sentenceOf(past.at(-1) ?? current, next);
    this.#set({ local: next, past, future: [], said, elsewhere: false });
    void this.flush();
  }

  undo = () => this.#travel("past", "future", "Undone.");

  redo = () => this.#travel("future", "past", "Done again.");

  #travel(from: "past" | "future", to: "past" | "future", word: string) {
    const target = this.#now[from].at(-1);
    const current = this.#now.local ?? this.#view;
    if (!target || !current) return;
    this.#key = null;
    this.#unsaved.push({ edit: () => target, typed: null });
    this.#set({
      [from]: this.#now[from].slice(0, -1),
      [to]: [...this.#now[to], current],
      local: target,
      said: `${word} ${sentenceOf(current, target)}`,
      elsewhere: false,
    });
    void this.flush();
  }

  /** Saves what is not saved yet. One call at a time, each based on the one before. */
  flush = async (): Promise<void> => {
    if (this.#now.saving) return;
    this.#set({ saving: true, failed: null });
    while (this.#base && this.#now.local && !Equal.equals(this.#now.local, this.#base)) {
      const base = this.#base;
      const next = this.#now.local;
      const sent = this.#unsaved.length;
      try {
        await this.#save(base.workflow, next);
      } catch (error) {
        this.#refuse(asCallError(error));
        break;
      }
      this.#stale.push(base);
      this.#base = next;
      this.#unsaved.splice(0, sent);
    }
    if (!this.#now.failed) this.#unsaved = [];
    this.#set({ saving: false });
    if (this.#view && !this.#now.failed) this.#compare(this.#view);
  };

  // "notNow" means that the drawing on the server is another one by now. Anything else can be tried
  // again as it is.
  #refuse(problem: CallError) {
    if (problem.reason !== "notNow") {
      this.#set({ failed: problem });
      return;
    }
    const typed = this.#unsaved.findLast((one) => one.typed !== null)?.typed ?? null;
    const edits = this.#unsaved.map(({ edit }) => edit);
    this.#forget(this.#view);
    this.#set({ ...nothing, saving: true, refused: { problem, typed, edits } });
  }

  /** Makes a refused change once more, on the drawing as it is now. */
  again = () => {
    const { refused } = this.#now;
    if (!refused) return;
    this.#set({ refused: null });
    const [first, ...others] = refused.edits;
    if (!first) return;
    const typed = refused.typed === null ? {} : { typed: refused.typed };
    this.change((drawing) => others.reduce((now, edit) => edit(now), first(drawing)), typed);
  };

  dismiss = () => this.#set({ refused: null, elsewhere: false });
}
