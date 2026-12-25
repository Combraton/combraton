// What the person writes to a question: a note for the step before it, or an answer of their own.
import { oneLine } from "@combraton/drawing";
import type { OpenRequest, RequestAnswer } from "@combraton/drawing/views";
import { useState } from "react";

import { Button } from "../parts/button.tsx";
import { fieldLook } from "../parts/field.tsx";
import { useWarnBeforeClose } from "../parts/warn-before-close.ts";
import type { Sending } from "../use-send.ts";
import { useKeptNote } from "./kept-notes.ts";

const ownKey = (requestId: string) => `${requestId} say`;

/** Asks before the page goes with words to this request that are not sent, also while it is put off. */
export function useWarnOfWords({ requestId, title }: Pick<OpenRequest, "requestId" | "title">) {
  const [note] = useKeptNote(requestId);
  const [own] = useKeptNote(ownKey(requestId));
  const to = `to “${oneLine(title)}”`;
  useWarnBeforeClose((note ?? "").trim() !== "", `Your note ${to}`);
  useWarnBeforeClose((own ?? "").trim() !== "", `Your answer ${to}`);
}

interface WordsProps {
  readonly requestId: string;
  readonly sending: Sending;
  readonly answer: (answer: RequestAnswer) => Promise<boolean>;
}

function NoteForm({
  note,
  onNote,
  isOpenedHere,
  sending,
  answer,
}: Omit<WordsProps, "requestId"> & {
  readonly note: string;
  readonly onNote: (note: string | null) => void;
  readonly isOpenedHere: boolean;
}) {
  const send = async () => {
    if (await answer({ kind: "sendBack", note: note.trim() })) onNote(null);
  };
  return (
    <form
      className="flex w-full flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <textarea
        // A note that was there before must not take the keyboard from where the person is.
        autoFocus={isOpenedHere}
        aria-label="What should be different?"
        placeholder="What should be different?"
        rows={2}
        value={note}
        onChange={(event) => onNote(event.target.value)}
        className="w-full rounded-lg border border-input bg-popover px-2 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="small" disabled={sending.off || note.trim() === ""}>
          Send back
        </Button>
        <Button look="quiet" size="small" onClick={() => onNote(null)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** A note for the step before the question. The person is the limit, so this is not a loop. */
export function SendBack({ requestId, small, ...props }: WordsProps & { readonly small: boolean }) {
  const [note, setNote] = useKeptNote(requestId);
  const [isOpenedHere, setIsOpenedHere] = useState(false);
  if (note !== null) return <NoteForm {...{ note, isOpenedHere, ...props }} onNote={setNote} />;
  const open = () => {
    setIsOpenedHere(true);
    setNote("");
  };
  return (
    <Button
      look="quiet"
      size={small ? "small" : "normal"}
      disabled={props.sending.off}
      onClick={open}
    >
      Send it back with a note
    </Button>
  );
}

/** The words of an own answer, kept as a note is, and whether their field is open in this place. */
export function useOwnWords(requestId: string) {
  const [words, setWords] = useKeptNote(ownKey(requestId));
  // Words that are there already are shown, and leave the keyboard where the person is.
  const [open, setOpen] = useState<"found" | "here" | null>(words === null ? null : "found");
  const toggle = () => {
    if (open !== null && words?.trim() === "") setWords(null);
    if (open === null && words === null) setWords("");
    setOpen(open === null ? "here" : null);
  };
  return { words: words ?? "", setWords, open, toggle };
}

/** One line for an answer that none of the buttons gives. */
export function OwnWords({
  own: { words, setWords, open },
  sending,
  answer,
}: Omit<WordsProps, "requestId"> & { readonly own: ReturnType<typeof useOwnWords> }) {
  if (open === null) return null;
  const send = async () => {
    if (await answer({ kind: "say", text: words.trim() })) setWords(null);
  };
  return (
    <form
      className="flex flex-wrap gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (words.trim() !== "" && !sending.off) void send();
      }}
    >
      <input
        data-own-words
        autoFocus={open === "here"}
        autoComplete="off"
        aria-label="Your own answer"
        placeholder="Or write your own answer"
        value={words}
        onChange={(event) => setWords(event.target.value)}
        className={`${fieldLook} flex-[1_1_10rem]`}
      />
      <Button type="submit" disabled={sending.off || words.trim() === ""}>
        Send
      </Button>
    </form>
  );
}
