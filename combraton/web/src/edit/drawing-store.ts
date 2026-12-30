// Keeps the edits of one drawing: each is saved at once, can be undone, and never undoes another's.
import * as Equal from "effect/Equal";

import { warnBeforeClose } from "../parts/warn-before-close.ts";
import { asCallError } from "../problems.ts";
import { bringTogether, type Drawing, loopsGone } from "./bring-together.ts";
import { loopGoneWords } from "./clash-words.ts";
import { agreedOn, type Clash, copyPart, takenFrom } from "./clash.ts";
import { isUnsaved } from "./saving-words.ts";
import {
  type Asked,
  type Call,
  type ChangeOptions,
  type Edit,
  type Edits,
  nothing,
  type Save,
  sentenceOf,
} from "./store-state.ts";
import { blurred, heard } from "./fields.ts";
import { travelled, type Way } from "./travel.ts";

export type { Drawing } from "./bring-together.ts";
export type { Asked, Edit, Edits } from "./store-state.ts";

/** The edits of one drawing. `see` gives it each drawing that the server sends. */
export class DrawingStore {
  /** Where the person finds it, for the question before the page is closed. */
  place = "";
  #save: Save;
  #now = nothing;
  #listeners = new Set<() => void>();
  /** What we last agreed on with the server. Where the two differ openly, what it was before. */
  #base: Drawing | null = null;
  // Saves that got no good answer yet, and the number that the server refused to start from.
  #unanswered: Drawing[] = [];
  #refused: number | null = null;
  // The field the person is typing in, as the last letter left it, and whether the next letter
  // belongs to the last undo step.
  #typed: { readonly key: string; readonly before: Drawing; readonly after: Drawing } | null = null;
  #joins = true;
  #release: (() => void) | null = null;
  #expectsAnother = false;
  // What an agent did for the person and is among the steps that can be undone.
  #known = new Set<string>();
  // The person pressed something that changes the drawing on the server, and nothing came yet.
  #isPressed = false;

  constructor(save: Save, said: string | null = null) {
    this.#save = save;
    this.#now = { ...nothing, said };
  }

  read = (): Edits => this.#now;

  subscribe = (onChange: () => void) => {
    this.#listeners.add(onChange);
    return () => void this.#listeners.delete(onChange);
  };

  // Also when no screen shows the drawing any more: what is not saved is kept only here.
  #warn() {
    if (isUnsaved(this.#now)) this.#release ??= warnBeforeClose(this.place);
    else {
      this.#release?.();
      this.#release = null;
    }
  }

  #set(change: Partial<Edits>) {
    this.#now = { ...this.#now, ...change };
    this.#warn();
    for (const listener of this.#listeners) listener();
  }

  /** A drawing that the server sends, with its number. */
  see(view: Drawing, version: number) {
    if (!this.#base) {
      this.#base = view;
      this.#set({ mine: view, theirs: view, version });
    } else if (version > this.#now.version) {
      this.#news(view, version);
    } else if (version === this.#now.version && this.#now.failed) {
      // Heard from the server again, for example after the connection was lost.
      void this.#flush();
    }
  }

  // A higher number: a save of ours whose answer is not here, or somebody's.
  #news(view: Drawing, version: number) {
    const sent = this.#unanswered;
    const { theirs: before, past } = this.#now;
    this.#unanswered = [];
    const ours = sent.some((one) => Equal.equals(one, view));
    const expected = this.#expectsAnother;
    // Then only the number is new, as after another goal, which is no part of the drawing.
    const isSame = Equal.equals(before, view);
    if (ours) {
      this.#base = view;
    } else if (this.#base) {
      this.#expectsAnother = false;
      // What of ours arrived although its answer did not is agreed on.
      this.#base = heard(this.#base, view, sent);
      this.#guardTyped();
      this.#joins = false;
    }
    this.#set({ theirs: view, version, ...(ours ? { saved: true } : {}) });
    this.#bring(sent);
    if (!ours) {
      const { mine, both } = this.#now;
      const together = !Equal.equals(mine, view);
      const news = together ? "together" : expected || this.#isPressed ? null : "elsewhere";
      if (!isSame) this.#set({ news: both.length > 0 ? null : news });
      if (this.#isPressed && before && !isSame) {
        this.#set({ past: [...past, { before, after: view }], future: [] });
      }
      this.#isPressed = false;
    }
    void this.#flush();
  }

  // The text the person is typing counts as not agreed on, also when it is saved: another one from
  // elsewhere is then a clash, and never lands under their next letter.
  #guardTyped() {
    const typed = this.#typed;
    if (!typed || !this.#base) return;
    const unknown = blurred(typed.before, typed.after);
    this.#base = bringTogether(typed.after, this.#base, unknown).drawing;
  }

  /** The person has left the field they typed in. */
  leaveField = () => {
    this.#typed = null;
  };

  // Brings what the server has into what the person sees.
  #bring(sent: readonly Drawing[] = []) {
    const { mine, theirs } = this.#now;
    if (!this.#base || !mine || !theirs) return;
    const { drawing, both } = bringTogether(this.#base, mine, theirs, sent);
    const [gone] = loopsGone(this.#base, mine, theirs, drawing);
    this.#base = agreedOn(this.#base, theirs, both);
    // With a save that got no answer we do not know what the server has.
    const same = Equal.equals(drawing, theirs) && this.#unanswered.length === 0;
    this.#set({
      mine: drawing,
      both,
      ...(gone ? { loopGone: loopGoneWords(gone, mine) } : {}),
      ...(both.length > 0 || same ? { failed: null } : {}),
    });
  }

  change(edit: Edit, { key, say }: ChangeOptions = {}) {
    const { mine, past } = this.#now;
    if (!mine) return;
    const next = edit(mine);
    if (Equal.equals(next, mine)) return;
    const same = this.#joins && key !== undefined && key === this.#typed?.key;
    const last = same ? past.at(-1) : undefined;
    const before = last?.before ?? mine;
    this.#typed = key === undefined ? null : { key, before: mine, after: next };
    this.#joins = true;
    this.#set({
      mine: next,
      past: [...(last ? past.slice(0, -1) : past), { before, after: next }],
      future: [],
      said: say ?? sentenceOf(before, next),
      typing: key !== undefined,
      news: null,
      loopGone: null,
    });
    this.#bring();
    void this.#flush();
  }

  undo = () => this.#travel({ from: "past", to: "future", word: "Undone." });

  redo = () => this.#travel({ from: "future", to: "past", word: "Done again." });

  #travel(way: Way) {
    const next = travelled(this.#now, way);
    if (next === null) return;
    this.#typed = null;
    this.#set(next);
    this.#bring();
    void this.#flush();
  }

  /** Keeps the drawing as it is, just before an agent is asked for another one. */
  ask(what: Asked) {
    this.#expectsAnother = true;
    this.#set({ asked: what });
  }

  /** The person has decided, or nothing was asked after all. */
  forget() {
    this.#expectsAnother = false;
    this.#set({ asked: null });
  }

  /**
   * What an agent did because the person asked is undone like their own changes. `key` names it, and
   * `without` gives the drawing without it, or the same one where nothing of it is left.
   */
  didForThem(key: string, without: Edit) {
    const { mine, past } = this.#now;
    if (!mine || this.#known.has(key)) return;
    this.#known.add(key);
    this.#joins = false;
    const before = without(mine);
    if (Equal.equals(before, mine)) return;
    this.#set({ past: [...past, { before, after: mine }], future: [], news: null });
  }

  /** Said before a press that changes the drawing on the server: what comes then can be undone. */
  pressed(isPressed: boolean) {
    this.#isPressed = isPressed;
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
    this.change((mine) => takenFrom(mine, theirs, clash));
    this.#bring();
    void this.#flush();
  };

  /** Sends once more what was not saved. */
  retry = () => {
    this.#refused = null;
    return this.#flush();
  };

  // What is to be sent now, or `null`.
  #next(): Call | null {
    const { mine, theirs, both, version } = this.#now;
    if (!mine || !theirs || both.length > 0 || version === this.#refused) return null;
    // A save with no answer is followed by another, also of what was there before it.
    if (this.#unanswered.length === 0 && Equal.equals(mine, theirs)) return null;
    return { basedOn: version, from: theirs, next: mine };
  }

  // One call at a time, each based on what the server has by then.
  async #flush(): Promise<void> {
    if (this.#now.saving) return;
    for (let call = this.#next(); call; call = this.#next()) {
      this.#unanswered.push(call.next);
      this.#set({ saving: true, failed: null });
      try {
        const { version } = await this.#save(call.basedOn, call.next);
        this.#arrived(call, version);
      } catch (error) {
        const problem = asCallError(error);
        // Refused is not saved. Anything else may have arrived although its answer did not.
        if (problem.reason === "notNow") this.#unanswered.pop();
        // Something newer has been heard of meanwhile: send what is still to be sent.
        if (this.#now.version > call.basedOn) continue;
        if (problem.reason === "notNow") this.#refused = call.basedOn;
        this.#set({ failed: problem });
        if (problem.reason !== "notNow") break;
      }
    }
    // Nothing may be left to send, as when a change was taken back before the refusal came.
    const { mine, theirs } = this.#now;
    const done = this.#unanswered.length === 0 && Equal.equals(mine, theirs);
    this.#set({ saving: false, ...(done ? { failed: null } : {}) });
  }

  #arrived({ basedOn, from, next }: Call, version: number) {
    this.#refused = null;
    this.#unanswered = [];
    const { version: known, mine, theirs } = this.#now;
    if (version === known && version > basedOn && mine && theirs) {
      // The news of this save came first. What it says is our drawing as the server keeps it, which
      // can differ from what was sent: it takes invisible signs out of the answers.
      this.#base = theirs;
      this.#set({ mine: bringTogether(next, mine, theirs).drawing, both: [], saved: true });
    } else {
      // What was sent is agreed on now, also when something newer has been heard of meanwhile.
      if (this.#base) this.#base = bringTogether(from, this.#base, next).drawing;
      if (version < known) this.#guardTyped();
      this.#set({ saved: true, ...(version < known ? {} : { theirs: next, version }) });
    }
    this.#bring();
  }
}
