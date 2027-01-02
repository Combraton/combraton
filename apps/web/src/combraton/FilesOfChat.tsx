// oxlint-disable combraton/no-untranslated-copy -- words on screen are plain English, as on our screens
// "Changed files" beside a normal chat, with what the app knows of the chat.
import type { ScopedThreadRef } from "@combraton-base/contracts";
import { CallError } from "@combraton/drawing/views";
import {
  type AnswerFile,
  ChatFiles,
  FileLines,
  keptOpen,
  type KeptOpen,
  type OpensAt,
} from "@combraton/web/chat-files";

import { useThreadShell } from "../state/entities";
import { useCheckpointDiff } from "../state/queries";
import { folderOf, useAnswerChanges } from "./answerChanges";
import { useAskedFiles } from "./besideChat";
import { changeOfFile } from "./changeOfFile";
import { useIsQuickChat } from "./plainChat";

const opened = new Map<string, KeptOpen>();
/** Which files are open, for as long as the page is. */
function openOf(chat: string): KeptOpen {
  const open = opened.get(chat) ?? keptOpen();
  opened.set(chat, open);
  return open;
}

const notRead = new CallError({
  reason: "failed",
  message: "The change could not be loaded.",
  nextAction: "Try again.",
});

function Lines({
  threadRef: { environmentId, threadId },
  turnCount,
  file,
  opensAt,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly turnCount: number;
  readonly file: AnswerFile;
  readonly opensAt: OpensAt;
}) {
  const { data, error, refresh } = useCheckpointDiff({
    environmentId,
    threadId,
    fromTurnCount: Math.max(0, turnCount - 1),
    toTurnCount: turnCount,
    // The numbers beside the file count every line.
    ignoreWhitespace: false,
    cacheScope: null,
  });
  const value = data && changeOfFile(data, file);
  const at = value?.how === "removed" ? "" : opensAt;
  const answered = { value, problem: error === null ? null : notRead };
  return <FileLines answered={answered} opensAt={at} onAgain={refresh} />;
}

/** What the answers of this chat changed. It is there only while the person wants it. */
export default function FilesOfChat({
  chat,
  threadRef,
  onClose,
}: {
  readonly chat: string;
  readonly threadRef: ScopedThreadRef;
  readonly onClose: () => void;
}) {
  const { answers, places } = useAnswerChanges(threadRef);
  const asked = useAskedFiles();
  const thread = useThreadShell(threadRef);
  const isQuick = useIsQuickChat(threadRef.environmentId, thread?.projectId ?? null);
  if (thread === null || asked === null) return null;
  const { place, note } = folderOf({ ...thread, isQuick });
  const opensAt = (file: AnswerFile): OpensAt =>
    file.isElsewhere
      ? "It is in another repository, so it does not open from here."
      : (place ?? "");
  return (
    <ChatFiles
      {...{ answers, place, note, asked, onClose }}
      isWorking={thread.runtime?.activeRunId != null}
      open={openOf(chat)}
      renderLines={(file) => {
        const turnCount = places.get(file.answerId);
        return turnCount === undefined ? (
          <p className="border-t px-8.5 py-2 text-sm">
            The answer that changed this file was taken back.
          </p>
        ) : (
          <Lines {...{ threadRef, turnCount, file }} opensAt={opensAt(file)} />
        );
      }}
    />
  );
}
