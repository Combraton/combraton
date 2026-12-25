// oxlint-disable combraton/no-untranslated-copy -- words on screen are plain English, as on our screens
// Comments that the person was writing on lines that are not on the screen any more. Nothing typed is
// lost: the words stand here with the file and the lines that they were written for.
import { useMessages } from "gt-react";
import { useState } from "react";

import { Button } from "../components/ui/button";
import { Textarea } from "../components/ui/textarea";
import { reviewCommentRangeText } from "../lib/composerContextRecords";
import type { ReviewCommentContext } from "../reviewCommentContext";
import { commentDrafts, draftWords } from "./commentDrafts";

function Left({
  draft,
  onAdd,
  onDrop,
}: {
  readonly draft: ReviewCommentContext;
  readonly onAdd: ((text: string) => void) | null;
  readonly onDrop: () => void;
}) {
  const [text, setText] = useState(() => draftWords.get(draft.id));
  const lines = reviewCommentRangeText(draft.rangeLabel, useMessages());
  const place = `${draft.filePath}, line ${lines}`;
  return (
    <section
      aria-label={`Your comment on ${place}`}
      className="flex shrink-0 flex-col gap-2 rounded-lg border p-3 text-sm"
    >
      <p>
        You began a comment on{" "}
        <span className="font-mono text-xs wrap-anywhere">{draft.filePath}</span>, line {lines}.
        That line is not shown here now.
        {onAdd === null ? " Your comment cannot be sent now." : null}
      </p>
      <Textarea
        aria-label={`Comment on ${place}`}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          draftWords.set(draft.id, event.target.value);
        }}
      />
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="xs" variant="ghost" onClick={onDrop}>
          Discard
        </Button>
        {onAdd === null ? null : (
          <Button size="xs" disabled={text.trim() === ""} onClick={() => onAdd(text.trim())}>
            Comment
          </Button>
        )}
      </div>
    </section>
  );
}

/** The comments that have words and no line. Without `onAdd` none can be sent. */
export function LeftComments({
  chat,
  drafts,
  onAdd,
}: {
  readonly chat: string;
  readonly drafts: readonly ReviewCommentContext[];
  readonly onAdd: ((comment: ReviewCommentContext) => void) | null;
}) {
  return drafts.map((draft) => (
    <Left
      key={draft.id}
      draft={draft}
      onAdd={
        onAdd &&
        ((text) => {
          onAdd({ ...draft, text });
          commentDrafts.drop(chat, draft.id);
        })
      }
      onDrop={() => commentDrafts.drop(chat, draft.id)}
    />
  ));
}
