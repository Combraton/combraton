// What each message box is to start: one agent, or a workflow, maybe in the place of an old draft.
import { StartFrom } from "@combraton/drawing/views";
import type { OldDraft, StartKind } from "@combraton/web";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { create } from "zustand";

/** The choice at one message box. */
export interface BoxState {
  readonly kind: StartKind;
  /** The work that has started while the person went on typing or was in another chat. */
  readonly startedWorkId: string | null;
  /** The draft whose place the new workflow takes. */
  readonly replaces: OldDraft | null;
}

const oneAgent: BoxState = { kind: "agent", startedWorkId: null, replaces: null };

const Workflow = Schema.Struct({
  replaces: Schema.NullOr(
    Schema.Struct({
      workId: Schema.String,
      projectId: Schema.String,
      title: Schema.String,
      goal: Schema.String,
      seen: Schema.Number,
      from: StartFrom,
    }),
  ),
});
const read = Schema.decodeUnknownOption(Schema.fromJsonString(Workflow));

const keyOf = (boxKey: string) => `combraton.start ${boxKey}`;

// The words in the box outlive a reload. Without the choice, Send would then give them to one agent
// that works in the project's folder. A browser can forbid its storage, and then nothing is kept.
function keep(boxKey: string, { kind, replaces }: BoxState) {
  try {
    if (kind === "agent") sessionStorage.removeItem(keyOf(boxKey));
    else sessionStorage.setItem(keyOf(boxKey), JSON.stringify({ replaces }));
  } catch {
    // Full or forbidden.
  }
}

function kept(boxKey: string): BoxState {
  try {
    const workflow = Option.getOrNull(read(sessionStorage.getItem(keyOf(boxKey))));
    return workflow ? { ...oneAgent, kind: "workflow", ...workflow } : oneAgent;
  } catch {
    return oneAgent;
  }
}

// Kept outside the chat page, so that the choice and the note are there after a look elsewhere.
const useBoxes = create<Readonly<Record<string, BoxState>>>(() => ({}));

// What was read once stays the same object, as a screen that watches it needs.
const readBoxes = new Map<string, BoxState>();
function firstOf(boxKey: string): BoxState {
  const first = readBoxes.get(boxKey) ?? kept(boxKey);
  readBoxes.set(boxKey, first);
  return first;
}

/** Changes the choice at a message box. It is still there after a reload. */
export function changeBox(boxKey: string, next: Partial<BoxState>): void {
  const box = { ...(useBoxes.getState()[boxKey] ?? firstOf(boxKey)), ...next };
  useBoxes.setState({ [boxKey]: box });
  keep(boxKey, box);
}

/** The choice at this message box, and the way to change it. */
export function useBox(boxKey: string) {
  const state = useBoxes((boxes) => boxes[boxKey]) ?? firstOf(boxKey);
  return [state, (next: Partial<BoxState>) => changeBox(boxKey, next)] as const;
}
