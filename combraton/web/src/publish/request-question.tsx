// The question before a pull request: all that leaves this computer, and the words that go with it.
import { showSentence } from "@combraton/drawing";
import type { ToPullRequest } from "@combraton/drawing/views";
import { useMemo, useState } from "react";

import { Field, fieldLook } from "../parts/field.tsx";
import { FileChanges, FileNames } from "../receipt/file-changes.tsx";
import { NotProvedBox, Question, WarnBox } from "../receipt/question-parts.tsx";
import type { Asking } from "../receipt/use-asking.ts";
import { LeftOut, LostNote, UncommittedBox, Unsigned } from "./branch-facts.tsx";
import { leakingFiles, leaksIn } from "./hide.ts";
import { Commits, Hooks, OwnCommit, Where } from "./request-facts.tsx";

/** The title and the description, as the person has them now. */
export interface RequestWords {
  readonly title: string;
  readonly body: string;
}

const LONGEST_TITLE = 256;

function WordFields({
  words,
  onWords,
}: {
  readonly words: RequestWords;
  readonly onWords: (change: Partial<RequestWords>) => void;
}) {
  return (
    <>
      <Field label="Title">
        <input
          value={words.title}
          maxLength={LONGEST_TITLE}
          onChange={(event) => onWords({ title: event.target.value })}
          className={fieldLook}
        />
      </Field>
      <Field label="Description">
        <textarea
          rows={9}
          value={words.body}
          onChange={(event) => onWords({ body: event.target.value })}
          className={`${fieldLook} font-mono text-xs leading-4.5`}
        />
      </Field>
    </>
  );
}

// What goes along may tell too much. That is for the person to judge, so these are warnings.
function LeakingFiles({ files: changes, hide }: Pick<ToPullRequest, "files" | "hide">) {
  const files = useMemo(() => leakingFiles(changes, hide), [changes, hide]);
  if (files.length === 0) return null;
  return (
    <WarnBox title="Look at what the run wrote">
      <p className="mb-2">New lines here seem to hold a path of this computer or a key:</p>
      <FileNames files={files} />
    </WarnBox>
  );
}

function LeakingWords({
  found: { hide, message },
  words: { title, body },
}: {
  readonly found: ToPullRequest;
  readonly words: RequestWords;
}) {
  const leaks = leaksIn([title, body, message ?? ""].join("\n"), hide);
  return (
    <div role="status" className="empty:hidden">
      {leaks.length === 0 ? null : (
        <WarnBox title="Look at the words again">
          <p>They seem to hold {leaks.join(" and ")}.</p>
        </WarnBox>
      )}
    </div>
  );
}

function ReadIt({
  isRead,
  onRead,
}: {
  readonly isRead: boolean;
  readonly onRead: (isRead: boolean) => void;
}) {
  return (
    <>
      <p>They leave this computer, and everybody who can see that repository can read them.</p>
      <label className="flex items-start gap-2 font-medium">
        <input
          type="checkbox"
          checked={isRead}
          onChange={(event) => onRead(event.target.checked)}
          className="mt-0.75 size-4 shrink-0 accent-primary"
        />
        I have read this. These lines of mine may go along.
      </label>
    </>
  );
}

interface RequestQuestionProps {
  /** Whether the work grew from a chat. */
  readonly fromChat: boolean;
  readonly found: ToPullRequest;
  readonly words: RequestWords;
  readonly asking: Asking;
  readonly hasMoved: boolean;
  readonly onWords: (change: Partial<RequestWords>) => void;
  readonly onOpen: (uncommittedToo: boolean) => void;
  readonly onCancel: () => void;
}

/** Asks for one reading of what would be sent. */
export function RequestQuestion({
  found,
  fromChat,
  words,
  asking,
  hasMoved,
  onWords,
  onOpen,
  onCancel,
}: RequestQuestionProps) {
  const [isRead, setRead] = useState(false);
  const mustRead = found.uncommitted.length > 0 && !isRead;
  return (
    <>
      {asking.notice === "lost" ? <LostNote /> : null}
      <Where found={found} />
      <Question
        words="Open the pull request"
        busy="Sending it. This can take some minutes."
        why={mustRead ? "First tick that your lines that are not committed may go along." : null}
        off={mustRead || words.title.trim() === "" || words.body.trim() === ""}
        isOld={asking.notice === "notSeen" || hasMoved}
        asking={asking}
        onYes={() => onOpen(isRead)}
        onCancel={onCancel}
      >
        <UncommittedBox files={found.uncommitted} fromChat={fromChat}>
          <ReadIt isRead={isRead} onRead={setRead} />
        </UncommittedBox>
        <Commits found={found} />
        <LeakingFiles files={found.files} hide={found.hide} />
        <NotProvedBox items={found.notProved.map((line) => ({ words: showSentence(line) }))} />
        <p className="text-sm">
          The receipt is the description, so that reviewers see what was not proved. You can change
          both before they go.
        </p>
        <WordFields words={words} onWords={onWords} />
        <LeakingWords found={found} words={words} />
        <OwnCommit found={found} title={words.title} />
        <Unsigned unsigned={found.unsigned} />
        <Hooks hooks={found.hooks} />
        <FileChanges files={found.files} />
        <LeftOut leftOut={found.leftOut} fromChat={fromChat} />
      </Question>
    </>
  );
}
