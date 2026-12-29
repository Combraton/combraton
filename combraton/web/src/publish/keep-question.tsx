// The question before a branch is made: its name, what it holds, and that nothing else changes.
import { showSentence } from "@combraton/drawing";
import type { ToBranch } from "@combraton/drawing/views";
import { useEffect, useId, useRef } from "react";

import { Field, fieldLook } from "../parts/field.tsx";
import { FileChanges } from "../receipt/file-changes.tsx";
import { NotProvedBox, Question } from "../receipt/question-parts.tsx";
import type { Asking } from "../receipt/use-asking.ts";
import { counted } from "../receipt/words.ts";
import { Code, LeftOut, LostNote, UncommittedBox, Unsigned } from "./branch-facts.tsx";

/** What the person can write themselves. */
export interface BranchWords {
  readonly branch: string;
  readonly message: string;
}

// The name, and that another branch has it already. Then the keyboard goes back to it.
function NameField({
  value,
  taken,
  onChange,
}: {
  readonly value: string;
  readonly taken: string | null;
  readonly onChange: (value: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const why = useId();
  const isTaken = taken !== null && taken === value;
  useEffect(() => {
    if (taken !== null) input.current?.focus();
  }, [taken]);
  return (
    <div className="flex flex-col gap-1">
      <Field label="Name of the branch">
        <input
          ref={input}
          value={value}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-invalid={isTaken || undefined}
          aria-describedby={isTaken ? why : undefined}
          onChange={(event) => onChange(event.target.value)}
          className={`${fieldLook} font-mono`}
        />
      </Field>
      {isTaken ? (
        <p id={why} role="alert" className="text-sm text-destructive-foreground">
          A branch has this name already, or one that does not fit beside it. It was not touched.
          Choose another name.
        </p>
      ) : null}
    </div>
  );
}

function Above({ found }: { readonly found: ToBranch }) {
  return (
    <p className="text-sm wrap-anywhere">
      A new branch with {counted(found.files.length, "changed file")} goes into your repository, one
      commit after “{showSentence(found.after)}”, by {showSentence(found.by)}. Your files and the
      branch you work on stay as they are, and nothing leaves this computer.
    </p>
  );
}

interface KeepQuestionProps {
  /** Whether the work grew from a chat. */
  readonly fromChat: boolean;
  readonly found: ToBranch;
  readonly words: BranchWords;
  /** The name that was turned down last. */
  readonly taken: string | null;
  readonly asking: Asking;
  readonly hasMoved: boolean;
  readonly onWords: (change: Partial<BranchWords>) => void;
  readonly onKeep: () => void;
  readonly onCancel: () => void;
}

/** Asks for one reading of what the branch would hold. */
export function KeepQuestion({
  found,
  fromChat,
  words,
  taken,
  asking,
  hasMoved,
  onWords,
  onKeep,
  onCancel,
}: KeepQuestionProps) {
  const isEmpty = words.branch.trim() === "" || words.message.trim() === "";
  return (
    <>
      {asking.notice === "lost" ? <LostNote /> : null}
      <Above found={found} />
      <Question
        words="Keep as a branch"
        busy="Making the branch."
        off={isEmpty || words.branch === taken}
        isOld={asking.notice === "notSeen" || hasMoved}
        asking={asking}
        onYes={onKeep}
        onCancel={onCancel}
      >
        <NameField value={words.branch} taken={taken} onChange={(branch) => onWords({ branch })} />
        <Field label="What its commit says">
          <input
            value={words.message}
            onChange={(event) => onWords({ message: event.target.value })}
            className={fieldLook}
          />
        </Field>
        <UncommittedBox files={found.uncommitted} fromChat={fromChat}>
          <p>They will be in the commit of the branch.</p>
        </UncommittedBox>
        <NotProvedBox items={found.notProved.map((line) => ({ words: showSentence(line) }))} />
        <FileChanges files={found.files} />
        <LeftOut leftOut={found.leftOut} fromChat={fromChat} />
        <Unsigned unsigned={found.unsigned} />
      </Question>
    </>
  );
}

/** The branch is there, by this click or since before. */
export function KeptNote({ branch, files }: { readonly branch: string; readonly files: number }) {
  return (
    <p role="status" className="text-sm">
      The branch <Code>{branch}</Code> is in your repository, with {counted(files, "changed file")}.
      Your files and the branch you work on were not touched.
    </p>
  );
}
