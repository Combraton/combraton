// One template while it is being changed. Nothing is sent until the person presses "Save template".
import { checkWorkflow, type Template, withoutChatCard, type Workflow } from "@combraton/drawing";
import type { CallAnswer } from "@combraton/drawing/views";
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
  /** Its file is there, but holds no template now. `text` says why. */
  | { readonly is: "broken"; readonly text: string }
  | { readonly is: "gone" };

type Listed = CallAnswer<"listTemplates">;

/** What a screen shows of it. */
export interface TemplateEdits
  extends Omit<KeptTemplate, "mine">, Pick<Edits, "past" | "future" | "said" | "typing"> {
  /** A template has no answers yet, so `values` is always empty. */
  readonly mine: NonNullable<Edits["mine"]>;
  readonly elsewhere: Elsewhere | null;
  /** The last save was a good one, but the person had gone on meanwhile. */
  readonly wentOn: boolean;
}

const start = ({ mine, ...kept }: KeptTemplate): TemplateEdits => ({
  ...kept,
  mine: { workflow: mine, values: {} },
  past: [],
  future: [],
  said: null,
  typing: false,
  elsewhere: null,
  wentOn: false,
});

/** Whether leaving now would lose something: a change, or a template that was never saved. */
export const holdsChanges = ({ from, first, mine, share }: KeptTemplate) =>
  from === "new" || share !== isShared({ from }) || !Equal.equals(first, mine);

/** Whether the server has what was sent. It keeps a drawing as its checker writes it. */
const isSent = (sent: Workflow, there: Workflow) =>
  Equal.equals(there, withoutChatCard(checkWorkflow(sent, "person").workflow ?? sent));

const isShared = ({ from }: Pick<KeptTemplate, "from">) => from === "project";

/** Whether the server will make another template of it, whose name nobody knows yet. */
export const makesNew = ({ from, saved }: Pick<KeptTemplate, "from" | "saved">, share: boolean) =>
  saved === null || from === "builtIn" || share !== isShared({ from });

/** The changes of one template, with the way back. `keep` gets every state of it. */
export class TemplateStore implements Changes {
  #now: TemplateEdits;
  #listeners = new Set<() => void>();
  #keep: (kept: KeptTemplate) => void;
  // The field whose letters are taken back together.
  #typed: string | null = null;
  // Something is typed that is no change yet, because half of it would be a wrong one.
  #halfTyped = false;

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
    this.#tell();
    for (const listener of this.#listeners) listener();
  }

  #tell() {
    const { from, saved, first, mine, found, share, sent } = this.#now;
    this.#keep({ from, saved, first, mine: mine.workflow, found, share, sent });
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

  /** The person types something that becomes a change only when it is whole. */
  typeHalf = (isHalf: boolean) => {
    if (isHalf === this.#halfTyped) return;
    this.#halfTyped = isHalf;
    this.#tell();
    for (const listener of this.#listeners) listener();
  };

  /** Whether leaving now would lose something, or a save is still without an answer. */
  isUnsaved = () => {
    const { mine, sent } = this.#now;
    const isChanged = holdsChanges({ ...this.#now, mine: mine.workflow });
    return isChanged || this.#halfTyped || sent !== null;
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

  /** What is here goes to the server now, which had these templates before. */
  send = ({ templates }: Pick<Listed, "templates">) => {
    const { mine, share } = this.#now;
    const there = templates.map(({ templateId }) => templateId);
    this.#set({ sent: { workflow: mine.workflow, share, there }, wentOn: false });
  };

  /** The server has answered that it is not saved. */
  notSaved = () => this.#set({ sent: null });

  /**
   * The template that the server made of what was sent, or `undefined`. One of somebody else can have
   * the same drawing, so where it got a new name, it is only the one that came since then.
   */
  sentIn = ({ templates }: Pick<Listed, "templates">): Template | undefined => {
    const { saved, sent } = this.#now;
    if (sent === null) return undefined;
    const { workflow, share, there } = sent;
    const isIt = (one: Template) =>
      makesNew(this.#now, share)
        ? isShared(one) === share && one.from !== "builtIn" && !there.includes(one.templateId)
        : one.templateId === saved?.templateId;
    const [found, ...others] = templates.filter(
      (one) => isIt(one) && isSent(workflow, one.workflow),
    );
    return others.length === 0 ? found : undefined;
  };

  /**
   * What was sent is saved as `template`, and that is the new start. Gives `false` when the person
   * went on meanwhile: that is still here, and not saved.
   */
  savedAs = (template: Template): boolean => {
    const { mine, share, sent } = this.#now;
    const { from } = template;
    const first = sent?.workflow ?? template.workflow;
    const isLater = holdsChanges({ ...this.#now, from, first, mine: mine.workflow });
    const wentOn = this.#halfTyped || isLater;
    this.#set({ from, saved: template, first, share, sent: null, elsewhere: null, wentOn });
    return !wentOn;
  };

  /**
   * Compares with what the server has now. Another one than this window opened is said, and nothing
   * is saved over it unasked. A built-in one stays as it is, so there is nothing to lose.
   */
  compare = (list: Listed) => {
    const { from, saved, elsewhere } = this.#now;
    // The person's own, whose answer was lost, is nobody else's. The next save finds it.
    if (saved === null || from === "builtIn" || this.sentIn(list)) return;
    const template = list.templates.find((one) => one.templateId === saved.templateId);
    const fault = list.broken.find(({ file }) => file === saved.templateId);
    if (template && Equal.equals(template.workflow, saved.workflow)) {
      if (elsewhere) this.#set({ elsewhere: null });
    } else if (template) this.#set({ elsewhere: { is: "changed", template } });
    else this.#set({ elsewhere: fault ? { is: "broken", text: fault.text } : { is: "gone" } });
  };

  /** The person's own goes over what somebody else did. Where nothing is left it becomes a new one. */
  keepMine = () => {
    const { elsewhere } = this.#now;
    if (elsewhere?.is === "changed") this.#set({ saved: elsewhere.template, elsewhere: null });
    else if (elsewhere) this.#set({ saved: null, from: "new", elsewhere: null });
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
