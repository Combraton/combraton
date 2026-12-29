// "Changed files" beside a normal chat: what each of its answers changed, in the same list as of a run.
import type { OpenWhere } from "@combraton/drawing/views";
import { type ReactNode, useEffect, useMemo, useRef } from "react";

import { useNow } from "../parts/use-now.ts";
import { SidePanel } from "../work/side-panel.tsx";
import { answerWords, belowChatWords, listedOf } from "./chat-words.ts";
import type { ListedFile } from "./file-row.tsx";
import { FilesView } from "./files-view.tsx";
import type { KeptOpen } from "./kept-open.ts";
import { OpenFolder } from "./open-in.tsx";

export { FileLines, type OpensAt, type ShownLines } from "./file-lines.tsx";
export { keptOpen, type KeptOpen } from "./kept-open.ts";

/** What one answer changed. */
export interface AnswerChanges {
  readonly answerId: string;
  /** When the person wrote the message that it answers. `null` when that is not known. */
  readonly askedAt: string | null;
  readonly endedAt: string;
  /** All that changed, also what is not in `files`. */
  readonly count: number;
  readonly added: number;
  readonly removed: number;
  readonly files: readonly {
    readonly path: string;
    readonly added: number;
    readonly removed: number;
    /** It belongs to another repository than the folder of the chat. */
    readonly isElsewhere: boolean;
  }[];
}

/** One file as one answer changed it. A file that two answers changed is there twice. */
export interface AnswerFile extends ListedFile {
  readonly id: string;
  readonly answerId: string;
  readonly isElsewhere: boolean;
}

interface ChatFilesProps {
  /** Those that changed something, in the order of the chat. */
  readonly answers: readonly AnswerChanges[];
  /** The folder of the chat. `null` when it does not open from here, and `note` says why. */
  readonly place: OpenWhere | null;
  /** What this folder is to the person. */
  readonly note: string;
  /** Its agent is at work, and nobody has counted what it changes now. */
  readonly isWorking: boolean;
  readonly open: KeptOpen;
  /** The answer whose files the person asked for. Another object asks for the same ones again. */
  readonly asked: { readonly answerId: string };
  /** The lines of an open file, also of one whose answer was taken back meanwhile. */
  readonly renderLines: (file: AnswerFile) => ReactNode;
  readonly onClose: () => void;
}

// The keyboard goes to the files of the answer that was pressed, and they come into sight.
function useGoTo(asked: ChatFilesProps["asked"]) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const first = `[data-file^="${CSS.escape(asked.answerId)} "]`;
    box.current?.querySelector<HTMLElement>(first)?.focus();
  }, [asked]);
  return box;
}

/** The panel. It is there only while the person wants it. */
export function ChatFiles({
  answers,
  place,
  note,
  isWorking,
  open,
  asked,
  renderLines,
  onClose,
}: ChatFilesProps) {
  const now = useNow(false);
  const box = useGoTo(asked);
  const { files, count, unlisted, added, removed } = useMemo(() => listedOf(answers), [answers]);
  const of = new Map(answers.map((answer) => [answer.answerId, answer]));
  const button =
    place === null ? null : (
      <OpenFolder where={place} note="This opens your project folder itself, not a copy." />
    );
  return (
    <SidePanel title="Changed files" isNarrow growsWide onClose={onClose}>
      <div ref={box} className="min-h-0 flex-1 overflow-auto border-t bg-background">
        <FilesView<AnswerFile>
          head={{ count, added, removed, isOver: true, note, button }}
          files={files}
          isNewestFirst={false}
          empty="No answer in this chat changed a file."
          below={belowChatWords({ unlisted, isWorking })}
          at={0}
          isAsking={false}
          open={open}
          renderBy={({ answerId }) => {
            const answer = of.get(answerId);
            return answer === undefined
              ? "in an answer that was taken back"
              : answerWords(answer, now);
          }}
          renderLines={renderLines}
        />
      </div>
    </SidePanel>
  );
}
