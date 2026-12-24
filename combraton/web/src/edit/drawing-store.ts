// Keeps the edits of one drawing: each is saved at once, can be undone, and never undoes another's.
import { describeChange } from "@combraton/drawing";
import type { CallError } from "@combraton/drawing/views";
import * as Equal from "effect/Equal";

import { warnBeforeClose } from "../parts/warn-before-close.ts";
import { asCallError } from "../problems.ts";
import { bringTogether, type Drawing } from "./bring-together.ts";
import { agreedOn, type Clash, copyPart } from "./clash.ts";
import { isUnsaved } from "./saving-words.ts";

export type { Drawing } from "./bring-together.ts";

/** One change of a drawing. */
export type Edit = (drawing: Drawing) => Drawing;

/** A change of the person's own, as Undo keeps it. */
interface Done {
  readonly before: Drawing;
  readonly after: Drawing;
}

/** What a screen shows of the edits. */
export interface Edits {
  /** What the person sees and types into, or `null` before the drawing is here. */
  readonly mine: Drawing | null;
  /** What the server has. */
  readonly theirs: Drawing | null;
  readonly past: readonly Done[];
  readonly future: readonly Done[];
  /** What is different since the last change, in one sentence. */
  readonly said: string | null;
  /** The last change was typing, so what is said about it need not be read out. */
  readonly typing: boolean;
  /** Somebody else changed the drawing, and nothing is left to decide. */
  readonly news: "elsewhere" | "together" | null;
  /** What both changed differently. While there is one, nothing is sent. */
  readonly both: readonly Clash[];
  /** Why the last call did not save. */
  readonly failed: CallError | null;
  readonly saving: boolean;
  /** The server has said at least once that it saved. */
  readonly saved: boolean;
}

/** The drawing as it was before a change was asked for in words, to go back to. */
export interface Asked {
  readonly before: Drawing;
  /** The drawing as the server showed it then, so that a new one is known as the answer. */
  readonly shown: Drawing["workflow"];
  /** The sentence about the last change then. */
  readonly lastChange: string | null;
  /** When an agent last started on it then, so that a second failure with the same words counts. */
  readonly drawnAt: string | null;
}

/** Saves a drawing. `basedOn` is what the server had. */
export type Save = (basedOn: Drawing, next: Drawing) => Promise<unknown>;

const nothing: Edits = {
  mine: null,
  theirs: null,
  past: [],
  future: [],
  said: null,
  typing: false,
  news: null,
  both: [],
  failed: null,
  saving: false,
  saved: false,
};

/** One sentence about the step from one drawing to the next. */
function sentenceOf(before: Drawing, after: Drawing): string {
  const said = describeChange(before.workflow, after.workflow);
  if (said !== null) return said;
  return Equal.equals(before, after) ? "It is as it was." : "The same will happen as before.";
}

/** How one change is kept. */
export interface ChangeOptions {
  /** Changes with the same key in a row are undone together, such as the letters of one field. */
  readonly key?: string;
}

/** The edits of one drawing. `see` gives it each drawing that the server sends. */
export class DrawingStore {
  #save: Save;
  #now = nothing;
  #listeners = new Set<() => void>();
  /** What we last agreed on with the server. Where the two differ openly, what it was before. */
  #base: Drawing | null = null;
  // What was sent last, what the server had before our saves, and what it refused to start from.
  #sent: Drawing | null = null;
  #older: Drawing[] = [];
  #refused: Drawing | null = null;
  #key: string | null = null;
  #release: (() => void) | null = null;
  #asked: Asked | null = null;
  #expectsAnother = false;

  constructor(save: Save, said: string | null = null) {
    this.#save = save;
    this.#now = { ...nothing, said };
  }

  read = (): Edits => this.#now;

  subscribe = (onChange: () => void) => {
    // Back on the page: whatever the server shows now is what it has.
    if (this.#listeners.size === 0) this.#older = [];
    this.#listeners.add(onChange);
    return () => void this.#listeners.delete(onChange);
  };

  #set(change: Partial<Edits>) {
    this.#now = { ...this.#now, ...change };
    const unsaved = isUnsaved(this.#now);
    if (unsaved) this.#release ??= warnBeforeClose();
    else {
      this.#release?.();
      this.#release = null;
    }
    for (const listener of this.#listeners) listener();
  }

  see(view: Drawing) {
    const { theirs, failed } = this.#now;
    if (!this.#base) {
      this.#base = view;
      this.#set({ mine: view, theirs: view });
    } else if (Equal.equals(view, theirs)) {
      // Heard from the server again, for example after the connection was lost.
      if (failed) void this.#flush();
    } else if (!this.#older.some((one) => Equal.equals(one, view))) {
      this.#news(view);
    }
  }

  // The server has a drawing that is new to this page: ours that was on its way, or somebody's.
  #news(view: Drawing) {
    const ours = Equal.equals(view, this.#sent);
    if (ours) {
      this.#base = view;
      this.#older = [];
      this.#set({ theirs: view, saved: true });
      this.#bring();
    } else {
      const expected = this.#expectsAnother;
      this.#expectsAnother = false;
      this.#key = null;
      this.#set({ theirs: view });
      this.#bring();
      const { mine, both } = this.#now;
      const together = !Equal.equals(mine, view);
      const news = together ? "together" : expected ? null : "elsewhere";
      this.#set({ news: both.length > 0 ? null : news });
    }
    void this.#flush();
  }

  // Brings what the server has into what the person sees.
  #bring() {
    const { mine, theirs } = this.#now;
    if (!this.#base || !mine || !theirs) return;
    const { drawing, both } = bringTogether(this.#base, mine, theirs);
    this.#base = agreedOn(this.#base, theirs, both);
    const settled = both.length > 0 || Equal.equals(drawing, theirs);
    this.#set({ mine: drawing, both, ...(settled ? { failed: null } : {}) });
  }

  change(edit: Edit, { key }: ChangeOptions = {}) {
    const { mine, past } = this.#now;
    if (!mine) return;
    const next = edit(mine);
    if (Equal.equals(next, mine)) return;
    const last = key !== undefined && key === this.#key ? past.at(-1) : undefined;
    const before = last?.before ?? mine;
    this.#key = key ?? null;
    this.#set({
      mine: next,
      past: [...(last ? past.slice(0, -1) : past), { before, after: next }],
      future: [],
      said: sentenceOf(before, next),
      typing: key !== undefined,
      news: null,
    });
    this.#bring();
    void this.#flush();
  }

  undo = () => this.#travel("past", "future", "Undone.");

  redo = () => this.#travel("future", "past", "Done again.");

  // Takes one of the person's own changes back, or makes it again. Only what that change touched
  // moves, and only where nothing has happened to it since.
  #travel(from: "past" | "future", to: "past" | "future", word: string) {
    const done = this.#now[from].at(-1);
    const { mine } = this.#now;
    if (!done || !mine) return;
    const [start, end] = from === "past" ? [done.after, done.before] : [done.before, done.after];
    const next = bringTogether(start, mine, end).drawing;
    const moved = !Equal.equals(next, mine);
    this.#key = null;
    this.#set({
      mine: next,
      [from]: this.#now[from].slice(0, -1),
      [to]: moved ? [...this.#now[to], done] : this.#now[to],
      said: moved
        ? `${word} ${sentenceOf(mine, next)}`
        : "Nothing to undo there. It was changed somewhere else since.",
      typing: false,
      news: null,
    });
    this.#bring();
    void this.#flush();
  }

  /** What was asked for in words and not answered or not looked at yet. */
  asked = (): Asked | null => this.#asked;

  /** Keeps the drawing as it is, just before an agent is asked for another one. */
  ask(what: Asked) {
    this.#asked = what;
    this.#expectsAnother = true;
  }

  /** The person has decided, or nothing was asked after all. */
  forget() {
    this.#asked = null;
    this.#expectsAnother = false;
  }

  /** What both changed stays as the person has it. */
  keepMine = (clash: Clash) => {
    const { theirs } = this.#now;
    if (!theirs || !this.#base) return;
    this.#base = copyPart(this.#base, theirs, clash);
    this.#bring();
    void this.#flush();
  };

  /** The other side's answer is taken. It can be undone like any change. */
  takeTheirs = (clash: Clash) => {
    const { theirs } = this.#now;
    if (!theirs || !this.#base) return;
    this.#base = copyPart(this.#base, theirs, clash);
    this.change((mine) => copyPart(mine, theirs, clash));
    this.#bring();
    void this.#flush();
  };

  /** Sends once more what was not saved. */
  retry = () => {
    this.#refused = null;
    return this.#flush();
  };

  // What is to be sent now, or `null`.
  #next() {
    const { mine, theirs, both } = this.#now;
    if (!mine || !theirs || both.length > 0 || Equal.equals(mine, theirs)) return null;
    return Equal.equals(theirs, this.#refused) ? null : { basedOn: theirs, next: mine };
  }

  // One call at a time, each based on what the server has by then.
  async #flush(): Promise<void> {
    if (this.#now.saving) return;
    for (let call = this.#next(); call; call = this.#next()) {
      this.#sent = call.next;
      this.#set({ saving: true, failed: null });
      try {
        await this.#save(call.basedOn, call.next);
        this.#arrived(call.basedOn, call.next);
      } catch (error) {
        // The answer can be lost although the drawing arrived.
        if (Equal.equals(this.#now.theirs, call.next)) continue;
        const problem = asCallError(error);
        if (problem.reason === "notNow") this.#refused = call.basedOn;
        this.#set({ failed: problem });
        if (problem.reason !== "notNow") break;
      }
    }
    this.#set({ saving: false });
  }

  #arrived(basedOn: Drawing, next: Drawing) {
    this.#refused = null;
    // Nothing newer was heard of meanwhile.
    if (Equal.equals(this.#now.theirs, basedOn)) {
      this.#base = next;
      this.#older.push(basedOn);
      this.#set({ theirs: next });
    }
    this.#set({ saved: true });
  }
}
