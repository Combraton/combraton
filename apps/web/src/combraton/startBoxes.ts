// What each message box is to start: one agent, or a workflow, maybe in the place of an old draft.
import {
  parseScopedThreadKey,
  scopedThreadKey,
  scopeThreadRef,
} from "@combraton-base/client-runtime/environment";
import type { EnvironmentId, ScopedThreadRef } from "@combraton-base/contracts";
import { StartFrom } from "@combraton/drawing/views";
import { forgetStart, moveStart, type OldDraft, type StartKind } from "@combraton/web";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { create } from "zustand";

import { readComposerDraftPrompt, useComposerDraftStore } from "../composerDraftStore";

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

const prefix = "combraton.start ";

// A draft also has a project, and with that its key would be another one.
const boxKeyOf = ({ environmentId, threadId }: ScopedThreadRef) =>
  scopedThreadKey(scopeThreadRef(environmentId, threadId));

// The words of a box live in the browser's storage, and the choice lives there as long as they do.
// Without it, Send would give the old goal to one agent that works in the project's folder.
function hasWords(boxKey: string): boolean {
  const box = parseScopedThreadKey(boxKey);
  return box !== null && !!readComposerDraftPrompt(box)?.trim();
}

// A browser can forbid its storage, and then nothing is kept.
function keep(boxKey: string, { kind, replaces }: BoxState) {
  const key = `${prefix}${boxKey}`;
  try {
    if (kind === "agent" || !hasWords(boxKey)) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify({ replaces }));
  } catch {
    // Full or forbidden.
  }
}

// A new chat can go to another computer, and then its box has another key.
function moveBox(from: string, to: string) {
  const { [from]: box, ...others } = useBoxes.getState();
  if (!box) return;
  useBoxes.setState({ ...others, [to]: box }, true);
  keep(from, oneAgent);
  keep(to, box);
  moveStart(from, to);
}

// A choice goes with its words and with its chat, wherever they are changed. Only a box with a
// workflow needs that.
let isWatching = false;
function watchDrafts() {
  if (isWatching) return;
  isWatching = true;
  useComposerDraftStore.subscribe((now, before) => {
    for (const [id, draft] of Object.entries(now.draftThreadsByThreadKey)) {
      const was = before.draftThreadsByThreadKey[id];
      if (was && was.environmentId !== draft.environmentId) {
        moveBox(boxKeyOf(was), boxKeyOf(draft));
      }
    }
    if (now.draftsByThreadKey === before.draftsByThreadKey) return;
    for (const [boxKey, box] of Object.entries(useBoxes.getState())) {
      if (box.kind === "workflow") keep(boxKey, box);
    }
  });
}

// What was kept before this window opened. A choice whose words are gone goes too.
function readKept(): Readonly<Record<string, BoxState>> {
  const boxes: Record<string, BoxState> = {};
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue;
      const boxKey = key.slice(prefix.length);
      const workflow = Option.getOrNull(read(localStorage.getItem(key)));
      if (workflow && hasWords(boxKey)) {
        boxes[boxKey] = { ...oneAgent, kind: "workflow", ...workflow };
        watchDrafts();
      } else localStorage.removeItem(key);
    }
  } catch {
    // Forbidden.
  }
  return boxes;
}

// Kept outside the chat page, so that the choice and the note are there after a look elsewhere.
const useBoxes = create<Readonly<Record<string, BoxState>>>(readKept);

/** Changes the choice at a message box. It is kept as long as the words in the box. */
export function changeBox(boxKey: string, next: Partial<BoxState>): void {
  const box = { ...(useBoxes.getState()[boxKey] ?? oneAgent), ...next };
  useBoxes.setState({ [boxKey]: box });
  keep(boxKey, box);
  if (box.kind === "workflow") watchDrafts();
}

/** Forgets what was chosen and typed above the message box of a chat that is gone. */
export function forgetBox(chat: ScopedThreadRef): void {
  const boxKey = boxKeyOf(chat);
  const { [boxKey]: _gone, ...others } = useBoxes.getState();
  useBoxes.setState(others, true);
  keep(boxKey, oneAgent);
  forgetStart(boxKey);
}

/** Forgets them for all chats of a computer that was removed. */
export function forgetBoxesOn(computer: EnvironmentId): void {
  for (const boxKey of Object.keys(useBoxes.getState())) {
    const chat = parseScopedThreadKey(boxKey);
    if (chat?.environmentId === computer) forgetBox(chat);
  }
}

/** The choice at this message box, and the way to change it. */
export function useBox(boxKey: string) {
  const state = useBoxes((boxes) => boxes[boxKey]) ?? oneAgent;
  return [state, (next: Partial<BoxState>) => changeBox(boxKey, next)] as const;
}
