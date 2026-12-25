// One template while it is being changed. Nothing is sent until the person presses "Save template".
import type { Template } from "@combraton/drawing";
import * as Equal from "effect/Equal";

import {
  type ChangeOptions,
  type Changes,
  type Edit,
  type Edits,
  sentenceOf,
} from "../edit/store-state.ts";
import type { KeptTemplate } from "./kept-template.ts";

/** What somebody else did to the template since this window opened it. */
export type Elsewhere =
  | { readonly is: "changed"; readonly template: Template }
  | { readonly is: "gone" };

/** What a screen shows of it. */
export interface TemplateEdits
  extends Omit<KeptTemplate, "mine">, Pick<Edits, "past" | "future" | "said" | "typing"> {
  /** A template has no answers yet, so `values` is always empty. */
  readonly mine: NonNullable<Edits["mine"]>;
  readonly elsewhere: Elsewhere | null;
}

const start = ({ mine, ...kept }: KeptTemplate): TemplateEdits => ({
  ...kept,
  mine: { workflow: mine, values: {} },
  past: [],
  future: [],
  said: null,
  typing: false,
  elsewhere: null,
});

/** Whether leaving now would lose something: a change, or a template that was never saved. */
export const holdsChanges = ({ from, first, mine }: TemplateEdits) =>
  from === "new" || !Equal.equals(first, mine.workflow);

/** The changes of one template, with the way back. `keep` gets every state of it. */
export class TemplateStore implements Changes {
  #now: TemplateEdits;
  #listeners = new Set<() => void>();
  #keep: (kept: KeptTemplate) => void;
  // The field whose letters are taken back together.
  #typed: string | null = null;

  constructor(kept: KeptTemplate, keep: (kept: KeptTemplate) => void) {
    this.#now = start(kept);
    this.#keep = keep;
  }

  read = (): TemplateEdits => this.#now;

  subscribe = (onChange: () => void) => {
    this.#listeners.add(onChange);
    return () => void this.#listeners.delete(onChange);
  };

  #set(change: Partial<TemplateEdits>) {
    this.#now = { ...this.#now, ...change };
    const { from, saved, first, mine, found, share } = this.#now;
    this.#keep({ from, saved, first, mine: mine.workflow, found, share });
    for (const listener of this.#listeners) listener();
  }

  change(edit: Edit, { key, say }: ChangeOptions = {}) {
    const { mine, past } = this.#now;
    const next = edit(mine);
    if (Equal.equals(next, mine)) return;
    const last = key !== undefined && key === this.#typed ? past.at(-1) : undefined;
    const before = last?.before ?? mine;
    this.#typed = key ?? null;
    this.#set({
      mine: next,
      past: [...(last ? past.slice(0, -1) : past), { before, after: next }],
      future: [],
      said: say ?? sentenceOf(before, next),
      typing: key !== undefined,
    });
  }

  /** The person has left the field they typed in. */
  leaveField = () => {
    this.#typed = null;
  };

  undo = () => this.#travel("past", "future", "Undone.");

  redo = () => this.#travel("future", "past", "Done again.");

  #travel(from: "past" | "future", to: "past" | "future", word: string) {
    const done = this.#now[from].at(-1);
    if (!done) return;
    const next = from === "past" ? done.before : done.after;
    this.#typed = null;
    this.#set({
      mine: next,
      [from]: this.#now[from].slice(0, -1),
      [to]: [...this.#now[to], done],
      said: `${word} ${sentenceOf(this.#now.mine, next)}`,
      typing: false,
    });
  }

  /** What the server found that this page cannot. */
  find = (found: KeptTemplate["found"]) => this.#set({ found });

  /** Whether a new one becomes a file of the project. */
  shareIt = (share: boolean) => this.#set({ share });

  /**
   * What the server has now, or `null` when it is gone. Another one than this window opened is said,
   * and nothing is saved over it unasked. A built-in one stays as it is, so there is nothing to lose.
   */
  compare = (now: Template | null) => {
    const { from, saved, elsewhere } = this.#now;
    if (saved === null || from === "builtIn") return;
    if (now && Equal.equals(now.workflow, saved.workflow)) {
      if (elsewhere) this.#set({ elsewhere: null });
    } else this.#set({ elsewhere: now ? { is: "changed", template: now } : { is: "gone" } });
  };

  /** The person's own goes over what somebody else did. A removed one becomes a new one. */
  keepMine = () => {
    const { elsewhere } = this.#now;
    if (elsewhere?.is === "gone") this.#set({ saved: null, from: "new", elsewhere: null });
    else if (elsewhere) this.#set({ saved: elsewhere.template, elsewhere: null });
  };

  /** What somebody else made of it takes the place of the person's changes, and can be undone. */
  takeTheirs = () => {
    const { elsewhere } = this.#now;
    if (elsewhere?.is !== "changed") return;
    const { template } = elsewhere;
    this.change((now) => ({ ...now, workflow: template.workflow }), { say: "You see theirs now." });
    this.#set({ saved: template, first: template.workflow, elsewhere: null });
  };
}
