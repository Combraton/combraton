// What each message box is to start: one agent, or a workflow, maybe in the place of an old draft.
import {
  parseScopedThreadKey,
  scopedThreadKey,
  scopeThreadRef,
} from "@combraton-base/client-runtime/environment";
import type { EnvironmentId, ScopedProjectRef, ScopedThreadRef } from "@combraton-base/contracts";
import { StartFrom } from "@combraton/drawing/views";
import {
  boxNow,
  forgetStart,
  forgetWaiting,
  leaveStart,
  moveStart,
  offerStart,
  type OldDraft,
  type StartKind,
} from "@combraton/web";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { create } from "zustand";

import {
  type DraftId,
  readComposerDraftPrompt,
  useComposerDraftStore,
} from "../composerDraftStore";

/** The choice at one message box. */
export interface BoxState {
  readonly kind: StartKind;
  /** The work that has started while the person went on typing or was in another chat. */
  readonly started: { readonly workId: string; readonly environmentId: EnvironmentId } | null;
  /** The draft whose place the new workflow takes. */
  readonly replaces: OldDraft | null;
}

const oneAgent: BoxState = { kind: "agent", started: null, replaces: null };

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

type Drafts = ReturnType<typeof useComposerDraftStore.getState>["draftThreadsByThreadKey"];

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

// A new chat can go to another computer or get a new id, and then its box has another key.
function moveBox(from: string, to: string) {
  const { [from]: box, ...others } = useBoxes.getState();
  if (!box) return;
  useBoxes.setState({ ...others, [to]: box }, true);
  keep(from, oneAgent);
  keep(to, box);
  moveStart(from, to);
}

function followChats(now: Drafts, before: Drafts) {
  if (now === before) return;
  for (const [id, draft] of Object.entries(now)) {
    const was = before[id];
    const [from, to] = [was && boxKeyOf(was), boxKeyOf(draft)];
    if (from !== undefined && from !== to) moveBox(from, to);
  }
}

// A choice goes with its words and with its chat, wherever they are changed. Only a box with a
// workflow needs that.
let isWatching = false;
function watchDrafts() {
  if (isWatching) return;
  isWatching = true;
  useComposerDraftStore.subscribe((now, before) => {
    followChats(now.draftThreadsByThreadKey, before.draftThreadsByThreadKey);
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
export function changeBox(anyKey: string, next: Partial<BoxState>): void {
  const boxKey = boxNow(anyKey);
  const box = { ...(useBoxes.getState()[boxKey] ?? oneAgent), ...next };
  useBoxes.setState({ [boxKey]: box });
  keep(boxKey, box);
  if (box.kind === "workflow") watchDrafts();
}

/**
 * For a new chat that is still empty: the app then opens the new chat of the other project instead of
 * moving this one. Gives what brings the choice "Workflow" into it, once it is open. Answers for a
 * template are only offered to it, and what stands there already is never written over.
 */
export function takeChoiceAlong(draftId: DraftId) {
  const { getDraftSession } = useComposerDraftStore.getState();
  const was = getDraftSession(draftId);
  return (opened: { readonly draftId: DraftId } | null): void => {
    const now = opened && getDraftSession(opened.draftId);
    if (!was || !now) return;
    const [from, to] = [boxKeyOf(was), boxKeyOf(now)];
    const { [from]: box, [to]: there } = useBoxes.getState();
    if (from === to || box?.kind !== "workflow") return;
    // Words that stay behind keep their choice, or Send there would give them to one agent.
    const stays = offerStart(from, to) || there !== undefined || hasWords(from);
    if (stays) changeBox(to, { kind: "workflow" });
    else moveBox(from, to);
  };
}

/** Lets the answers wait in their project where an empty new chat of `before` is not there any more. */
export function leaveBoxesOf(before: Drafts): void {
  const now = useComposerDraftStore.getState().draftThreadsByThreadKey;
  for (const [id, draft] of Object.entries(before)) if (!now[id]) leaveStart(boxKeyOf(draft));
}

/** Names a project among those of all computers. */
export const projectKeyOf = (computer: EnvironmentId, projectId: string | null) =>
  `${computer} ${projectId}`;

/** Forgets what was chosen and typed above the message box of a chat that is gone. */
export function forgetBox(chat: ScopedThreadRef): void {
  const boxKey = boxKeyOf(chat);
  const { [boxKey]: _gone, ...others } = useBoxes.getState();
  useBoxes.setState(others, true);
  keep(boxKey, oneAgent);
  forgetStart(boxKey);
}

type Chat = Pick<ScopedThreadRef, "environmentId"> & { readonly id: ScopedThreadRef["threadId"] };

/** Forgets them for the new chats of a project that is gone, and for `chats`. */
export function forgetBoxesOf(project: ScopedProjectRef, chats: readonly Chat[] = []): void {
  const drafts = Object.values(useComposerDraftStore.getState().draftThreadsByThreadKey).filter(
    ({ environmentId, projectId }) =>
      environmentId === project.environmentId && projectId === project.projectId,
  );
  for (const draft of drafts) forgetBox(draft);
  for (const { environmentId, id } of chats) forgetBox(scopeThreadRef(environmentId, id));
  const gone = projectKeyOf(project.environmentId, project.projectId);
  forgetWaiting((projectKey) => projectKey === gone);
}

/** Forgets them for all chats of a computer that was removed. */
export function forgetBoxesOn(computer: EnvironmentId): void {
  for (const boxKey of Object.keys(useBoxes.getState())) {
    const chat = parseScopedThreadKey(boxKey);
    if (chat?.environmentId === computer) forgetBox(chat);
  }
  forgetWaiting((projectKey) => projectKey.startsWith(projectKeyOf(computer, "")));
}

/** The choice at this message box, and the way to change it. */
export function useBox(boxKey: string) {
  const state = useBoxes((boxes) => boxes[boxKey]) ?? oneAgent;
  return [state, (next: Partial<BoxState>) => changeBox(boxKey, next)] as const;
}
