// oxlint-disable combraton/no-untranslated-copy -- words on screen are plain English, as on our screens
// Comments that the person was writing and that have no open field on their lines now. Nothing typed is
// lost: the words stand here with the file and the lines that they were written for.
import { showSigns } from "@combraton/drawing";
import { useMessages } from "gt-react";
import { useState } from "react";

import { Button } from "../components/ui/button";
import { Textarea } from "../components/ui/textarea";
import { reviewCommentRangeText } from "../lib/composerContextRecords";
import type { ReviewCommentContext } from "../reviewCommentContext";
import { commentDrafts, draftWords } from "./commentDrafts";
import { fieldOf } from "./commentTyping";
import type { LeftComment } from "./useLineCommenting";

const takeKeyboard = (field: HTMLTextAreaElement | null) => {
  field?.focus();
  field?.setSelectionRange(field.value.length, field.value.length);
};

// Which comment it is, and why it stands here.
function Why({ left, canSend }: { readonly left: LeftComment; readonly canSend: boolean }) {
  const { comment, isShown } = left;
  const lines = reviewCommentRangeText(comment.rangeLabel, useMessages());
  return (
    <p>
      You began a comment on{" "}
      <span className="font-mono text-xs wrap-anywhere">{showSigns(comment.filePath)}</span>, line{" "}
      {lines}.{" "}
      {isShown
        ? "It stands here while another comment is open."
        : "That line is not shown here now."}
      {canSend ? null : " Your comment cannot be sent now."}
    </p>
  );
}

function Left({
  left,
  isTyping,
  onAdd,
  onDrop,
}: {
  readonly left: LeftComment;
  readonly isTyping: boolean;
  readonly onAdd: ((text: string) => void) | null;
  readonly onDrop: () => void;
}) {
  const { comment } = left;
  const [text, setText] = useState(() => draftWords.get(comment.id));
  // Who was typing on the line goes on here.
  const [goesOn] = useState(isTyping);
  const place = `${showSigns(comment.filePath)}, line ${reviewCommentRangeText(comment.rangeLabel, useMessages())}`;
  return (
    <section
      aria-label={`Your comment on ${place}`}
      className="flex shrink-0 flex-col gap-2 rounded-lg border p-3 text-sm"
    >
      <Why left={left} canSend={onAdd !== null} />
      <Textarea
        ref={goesOn ? takeKeyboard : undefined}
        {...fieldOf(comment.id)}
        aria-label={`Comment on ${place}`}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          draftWords.set(comment.id, event.target.value);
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

/** The comments that are not in the open field. Without `onAdd` none can be sent. */
export function LeftComments({
  step,
  comments,
  typing,
  onAdd,
}: {
  readonly step: string;
  readonly comments: readonly LeftComment[];
  /** The id of the comment in which the person is typing. */
  readonly typing: string | null;
  readonly onAdd: ((comment: ReviewCommentContext) => void) | null;
}) {
  return comments.map((left) => {
    const { comment } = left;
    const onDrop = () => commentDrafts.drop(step, comment.id);
    const add = (text: string) => {
      onAdd?.({ ...comment, text });
      onDrop();
    };
    return (
      <Left
        key={comment.id}
        left={left}
        isTyping={comment.id === typing}
        onAdd={onAdd && add}
        onDrop={onDrop}
      />
    );
  });
}
