// What the drawing store keeps and what a screen reads of it.
import { describeChange } from "@combraton/drawing";
import type { CallError } from "@combraton/drawing/views";
import * as Equal from "effect/Equal";

import type { Drawing } from "./bring-together.ts";
import type { Clash } from "./clash.ts";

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
  /** What the server has, and its number. */
  readonly theirs: Drawing | null;
  readonly version: number;
  readonly past: readonly Done[];
  readonly future: readonly Done[];
  /** What is different since the last change, in one sentence. */
  readonly said: string | null;
  /** The last change was typing, so what is said about it need not be read out. */
  readonly typing: boolean;
  /** Somebody else changed the drawing, and nothing is left to decide. */
  readonly news: "elsewhere" | "together" | null;
  /** A loop of the person's that went with a step somebody else removed, in one line. */
  readonly loopGone: string | null;
  /** What both changed differently. While there is one, nothing is sent. */
  readonly both: readonly Clash[];
  /** Why the last call did not save. */
  readonly failed: CallError | null;
  readonly saving: boolean;
  /** The server has said at least once that it saved. */
  readonly saved: boolean;
  /** What was asked for in words and not answered or not looked at yet. */
  readonly asked: Asked | null;
  /** Another goal is typed in the Plan and not saved. The store knows no goal: the page fills it in. */
  readonly hasNewGoal: boolean;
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

/** Saves a drawing. `basedOn` is the number of the one the server had. Gives the new number. */
export type Save = (basedOn: number, next: Drawing) => Promise<{ readonly version: number }>;

/** One save: what is sent, and what the server has by then, with its number. */
export interface Call {
  readonly basedOn: number;
  readonly from: Drawing;
  readonly next: Drawing;
}

/** What the parts that change a drawing need: they know nothing of who keeps it, or how. */
export interface Changes {
  readonly change: (edit: Edit, options?: ChangeOptions) => void;
  readonly undo: () => void;
  readonly redo: () => void;
  /** The person has left the field they typed in. */
  readonly leaveField: () => void;
}

/** A store before it has seen a drawing. */
export const nothing: Edits = {
  mine: null,
  theirs: null,
  version: 0,
  past: [],
  future: [],
  said: null,
  typing: false,
  news: null,
  loopGone: null,
  both: [],
  failed: null,
  saving: false,
  saved: false,
  asked: null,
  hasNewGoal: false,
};

/** One sentence about the step from one drawing to the next. */
export function sentenceOf(before: Drawing, after: Drawing): string {
  const said = describeChange(before.workflow, after.workflow);
  if (said !== null) return said;
  return Equal.equals(before, after) ? "It is as it was." : "The steps do the same as before.";
}

/** How one change is kept. */
export interface ChangeOptions {
  /** Changes with the same key in a row are undone together, such as the letters of one field. */
  readonly key?: string;
  /** Said in place of the sentence about the change, where that one would mislead. */
  readonly say?: string;
}
