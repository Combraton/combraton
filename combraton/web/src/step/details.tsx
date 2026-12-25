import { showSentence } from "@combraton/drawing";
import type { StepDetails } from "@combraton/drawing/views";
import { useCallback } from "react";

import { useCalls } from "../calls.ts";
import { type LineCommentsProps, useHost } from "../host.ts";
import { YouSaid } from "../memory/you-said.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { type Answered, useAnswer } from "../use-answer.ts";
import { Part } from "./step-plan.tsx";

/**
 * What the server knows about one round of a step, `null` meaning the latest. `news` changes when
 * there may be more to ask for.
 */
export function useStepDetails(
  runId: string,
  stepId: string,
  news: string,
  round: number | null,
): Answered<StepDetails> {
  const { stepDetails } = useCalls();
  const ask = useCallback(
    () => stepDetails({ runId, stepId, round }),
    [stepDetails, runId, stepId, round],
  );
  const { value, problem } = useAnswer(ask, news);
  // Details from before would look like those of now.
  return problem ? { value: null, problem } : { value, problem };
}

// Only the files as they are now can be compared, so the lines shown may be a later round's.
function Names({ files }: { readonly files: StepDetails["changedFiles"] }) {
  return (
    <>
      <p className="text-sm text-muted-foreground">
        The files as they are now are under the newest round.
      </p>
      <ul className="flex flex-col gap-1">
        {files.map((file) => (
          <li key={file.path} className="font-mono text-xs wrap-anywhere">
            {file.path}
          </li>
        ))}
      </ul>
    </>
  );
}

function Difference({ file }: { readonly file: StepDetails["changedFiles"][number] }) {
  const { Patch } = useHost();
  return (
    <section className="flex shrink-0 flex-col gap-1">
      <h3 className="font-mono text-xs wrap-anywhere">
        {file.path}, {file.how}
      </h3>
      {file.patch === null ? (
        <p className="text-xs text-muted-foreground">Not a text file.</p>
      ) : (
        <Patch patch={file.patch} />
      )}
    </section>
  );
}

/** The files a step changed, each with its difference. Of an earlier round, their names only. */
export function Changes({
  files,
  earlier = false,
  comments = null,
}: {
  readonly files: StepDetails["changedFiles"];
  readonly earlier?: boolean;
  /** Where comments on a line go. `null` where no message can be sent. */
  readonly comments?: Pick<LineCommentsProps, "chatId" | "onChat"> | null;
}) {
  const { LineComments } = useHost();
  if (earlier) return <Names files={files} />;
  if (files.length === 0) {
    return <p className="text-sm text-muted-foreground">This step changed no files.</p>;
  }
  const all = files.map((file) => <Difference key={file.path} file={file} />);
  if (comments === null) return all;
  const texts = files.flatMap(({ path, patch }) => (patch === null ? [] : [{ path, patch }]));
  if (texts.length === 0) return all;
  return (
    <>
      <LineComments {...comments} files={texts}>
        {all.filter((_one, index) => files[index]?.patch !== null)}
      </LineComments>
      {all.filter((_one, index) => files[index]?.patch === null)}
    </>
  );
}

/** What the step was given, its brief word for word, and what it wrote down itself. */
export function Given({ details }: { readonly details: StepDetails }) {
  const { brief, memoryGiven, notSearched } = details;
  return (
    <>
      <Part title="What it was told">
        <p className="text-sm leading-5 whitespace-pre-wrap">
          {brief ?? "It has not been told anything yet."}
        </p>
      </Part>
      <Part title="What the project remembers, given to it">
        {memoryGiven.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing.</p>
        ) : (
          <ul className="flex list-disc flex-col gap-1 ps-4 text-sm">
            {memoryGiven.map((memory) => (
              <li key={memory.memoryId}>
                {showSentence(memory.text)}
                {memory.maybeOutdated ? (
                  <span className="text-warning-foreground"> May be out of date.</span>
                ) : null}
                {memory.confirmed ? null : memory.quote === undefined ? (
                  <span className="text-muted-foreground"> Nobody has confirmed it.</span>
                ) : (
                  <YouSaid quote={memory.quote} className="text-muted-foreground" />
                )}
              </li>
            ))}
          </ul>
        )}
      </Part>
      {details.notes.length === 0 ? null : (
        <Part title="What it wrote down">
          <ul className="flex list-disc flex-col gap-1 ps-4 text-sm">
            {details.notes.map((note) => (
              <li key={note.memoryId}>{showSentence(note.text)}</li>
            ))}
          </ul>
        </Part>
      )}
      {notSearched.length === 0 ? null : (
        <Part title="Not looked through">
          <p className="text-sm">{showSentence(notSearched.join(" "))}</p>
        </Part>
      )}
    </>
  );
}

/** Says why the details are missing, or that they are on the way. */
export function Waiting({ answered }: { readonly answered: Answered<StepDetails> }) {
  if (answered.problem) return <ProblemNote problem={answered.problem} />;
  return <p className="text-sm text-muted-foreground">Loading…</p>;
}
