// What each message box is to start: one agent, or a workflow, maybe in the place of an old draft.
import {
  parseScopedThreadKey,
  scopedThreadKey,
  scopeThreadRef,
} from "@combraton-base/client-runtime/environment";
import type { ScopedProjectRef, ScopedThreadRef } from "@combraton-base/contracts";
import { StartFrom } from "@combraton/drawing/views";
import { forgetStart, type OldDraft, type StartKind } from "@combraton/web";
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

type Chat = Pick<ScopedThreadRef, "environmentId"> & { readonly id: ScopedThreadRef["threadId"] };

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

// A choice goes with its words, wherever they are changed. Only a box with a workflow needs that.
let isWatching = false;
function watchWords() {
  if (isWatching) return;
  isWatching = true;
  useComposerDraftStore.subscribe((now, before) => {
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
        watchWords();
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
  if (box.kind === "workflow") watchWords();
}

/** Forgets what was chosen and typed above the message box of a chat that is gone. */
export function forgetBox({ environmentId, threadId }: ScopedThreadRef): void {
  // A draft also has a project, and with that its key would be another one.
  const boxKey = scopedThreadKey(scopeThreadRef(environmentId, threadId));
  const { [boxKey]: _gone, ...others } = useBoxes.getState();
  useBoxes.setState(others, true);
  keep(boxKey, oneAgent);
  forgetStart(boxKey);
}

/** Forgets them for all chats of a project that is gone. A new chat may have moved to another one. */
export function forgetBoxesOf(project: ScopedProjectRef, chats: readonly Chat[] = []): void {
  const drafts = Object.values(useComposerDraftStore.getState().draftThreadsByThreadKey).filter(
    ({ environmentId, projectId }) =>
      environmentId === project.environmentId && projectId === project.projectId,
  );
  for (const draft of drafts) forgetBox(draft);
  for (const { environmentId, id } of chats) forgetBox(scopeThreadRef(environmentId, id));
}

/** The choice at this message box, and the way to change it. */
export function useBox(boxKey: string) {
  const state = useBoxes((boxes) => boxes[boxKey]) ?? oneAgent;
  return [state, (next: Partial<BoxState>) => changeBox(boxKey, next)] as const;
}
