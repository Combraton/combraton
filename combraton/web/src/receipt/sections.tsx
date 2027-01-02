// The parts of a receipt, in the order a colleague who was not there needs them.
import {
  asSentence,
  byItself,
  commandLimit,
  droppedLine,
  howOften,
  inFolder,
  noFileChanged,
  timeLine,
} from "@combraton/drawing";
import type { Receipt, RunView } from "@combraton/drawing/views";
import { type ReactNode, useId } from "react";

import type { WorkPlace } from "../host.ts";
import { CommandText } from "../parts/command-text.tsx";
import { StateWord } from "../parts/state-word.tsx";
import { useResult } from "../result/kept-result.ts";
import { Point } from "../result/not-checked.tsx";
import { ResultContent, ResultWaiting } from "../result/result-content.tsx";
import { answersGiven, doneLines, openAll, takenWords } from "./account.ts";
import { FileNames } from "./file-changes.tsx";
import { shownLine, shownReceipt, shownRun } from "./shown.ts";
import { type Decided, Notes } from "./notes.tsx";
import { branchWords, capital, costWords, counted, isOver } from "./words.ts";

/** A title on the left and what it says on the right, one below the other in a narrow window. */
function Section({
  title,
  tone = "text-muted-foreground",
  children,
}: {
  readonly title: string;
  readonly tone?: string;
  readonly children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="grid gap-x-4 gap-y-1 border-t py-3.25 @2xl/page:grid-cols-[6.875rem_1fr]"
    >
      {/* The result has titles of its own below this one. */}
      <h2 id={id} className={`text-[0.8125rem] font-semibold ${tone}`}>
        {title}
      </h2>
      <div className="flex min-w-0 flex-col gap-2">{children}</div>
    </section>
  );
}

// A list with dots before its lines.
const points = "flex list-disc flex-col gap-0.75 ps-4.5";

function Asked({ receipt, run }: { readonly receipt: Receipt; readonly run: RunView }) {
  return (
    <Section title="Asked">
      <p className="whitespace-pre-line">{receipt.asked}</p>
      {run.branchedFrom ? (
        <p className="text-muted-foreground">{branchWords(run.branchedFrom, run.workflow)}</p>
      ) : null}
    </Section>
  );
}

/** A receipt and its run as they came: their names say which line is the person's own answer. */
interface Told {
  readonly told: Receipt;
  readonly as: RunView;
}

// The same as on the tab "Result". A run that is not over has none yet.
function Came({ run, onPlace }: { readonly run: RunView } & Pick<SectionsProps, "onPlace">) {
  const { value } = useResult(run);
  const { runId } = run;
  const onStep = (stepId: string) => onPlace({ page: "drawing", runId, stepId });
  return (
    <Section title="Result" tone="text-foreground">
      <ResultWaiting {...{ run, onStep }} />
      {value === null ? null : (
        <ResultContent
          {...{ run, onStep }}
          result={value}
          onChanges={() => onPlace({ page: "drawing", runId, whole: "changes" })}
        />
      )}
    </Section>
  );
}

function Done({
  told,
  as,
  receipt,
  hasFiles,
}: Told & {
  readonly receipt: Receipt;
  /** Whether the files stand here, because no result above lists them. */
  readonly hasFiles: boolean;
}) {
  const lines = doneLines(told, as).map(shownLine);
  return (
    <Section title="Done">
      {lines.length === 0 ? <p>Nothing was finished.</p> : null}
      <ul className={points}>
        {lines.map(({ name, line, by, takenFrom }) => (
          <li key={name}>
            <span className="font-medium">{asSentence(name)}</span> {line}
            {by === null ? null : <span className="text-muted-foreground"> {by}.</span>}
            {takenFrom === null ? null : (
              <span className="text-muted-foreground"> {capital(takenWords(takenFrom))}.</span>
            )}
          </li>
        ))}
      </ul>
      {!hasFiles ? null : receipt.files.length === 0 ? (
        <p className="text-muted-foreground">{noFileChanged}</p>
      ) : (
        <details>
          <summary className="cursor-pointer text-muted-foreground">
            {counted(receipt.files.length, "file")} changed
          </summary>
          <div className="mt-1">
            <FileNames files={receipt.files} boxed />
          </div>
        </details>
      )}
    </Section>
  );
}

function Proved({ receipt }: { readonly receipt: Receipt }) {
  return (
    // Green says that a command passed, so the word is not green above "Nothing".
    <Section
      title="Proved"
      tone={receipt.proved.length > 0 ? "text-success-foreground" : "text-muted-foreground"}
    >
      {receipt.proved.length === 0 ? <p>Nothing. No command passed.</p> : null}
      <ul className="flex flex-col gap-2 empty:hidden">
        {receipt.proved.map(({ name, command, line }) => (
          <li key={name} className="flex flex-col gap-0.5">
            <span className="flex flex-wrap items-center gap-2">
              <StateWord word="Passed" tone="proved" />
              <span className="font-medium">{name}</span>
            </span>
            <div className="mt-1 rounded-lg bg-muted px-2.5 py-2 text-xs leading-4.5">
              <code className="block font-mono wrap-anywhere whitespace-pre-wrap before:content-['$_']">
                <CommandText>{command}</CommandText>
              </code>
              <span>{line}</span>
            </div>
          </li>
        ))}
      </ul>
      {receipt.proved.length === 0 ? null : (
        <p className="text-xs text-muted-foreground">Files that git ignores were not compared.</p>
      )}
    </Section>
  );
}

// The same lines as beside the button that merges, all of them, each with who says so.
function NotProved({ told, as }: Told) {
  const { value } = useResult(as);
  const items = openAll(told, as, value);
  const isProved = told.proved.length > 0;
  return (
    <Section title="Not proved" tone="text-warning-foreground">
      {items.length === 0 && !isProved ? <p>No command checked this work.</p> : null}
      <ul className="flex flex-col gap-2 empty:hidden">
        {items.map((item, at) => (
          // An agent can write the same line twice.
          // oxlint-disable-next-line react/no-array-index-key -- the lines never change their order
          <Point key={at} {...item} />
        ))}
      </ul>
      {/* True for every command, so it is no thing that is open here, and the list does not count it. */}
      {isProved ? <p className="text-xs text-muted-foreground">{commandLimit}</p> : null}
    </Section>
  );
}

function Decisions({ told, as, receipt }: Told & { readonly receipt: Receipt }) {
  const answers = answersGiven(told, as).map(shownLine);
  const own = receipt.decisions.filter(({ by }) => by === "person");
  return (
    <Section title="Decisions">
      {answers.length + own.length === 0 ? <p>You made no decision on the way.</p> : null}
      <ul className={points}>
        {answers.map(({ name, line }) => (
          <li key={name}>
            <span className="font-medium">{asSentence(name)}</span> {line}
          </li>
        ))}
        {own.map(({ memoryId, text }) => (
          <li key={memoryId}>{text}</li>
        ))}
      </ul>
    </Section>
  );
}

// Each yes that the app gave in the place of the person.
function Permissions({ allowedByItself = [] }: Pick<Receipt, "allowedByItself">) {
  if (allowedByItself.length === 0) return null;
  return (
    <Section title="Permissions">
      <ul className={points}>
        {allowedByItself.map(({ stepId, name, command, folder, times }) => (
          <li key={`${stepId}\n${folder}\n${command}`} className="wrap-anywhere">
            <span className="font-medium">{asSentence(name)}</span> {byItself}{" "}
            <code className="font-mono text-xs whitespace-pre-wrap">
              <CommandText>{command}</CommandText>
            </code>{" "}
            {inFolder(folder)}
            {howOften(times)}
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Cost({ receipt, run }: { readonly receipt: Receipt; readonly run: RunView }) {
  const isSecond = run.path === "second";
  return (
    <Section title="Cost and time">
      <p>
        {costWords(receipt)}
        {isSecond ? " Only the steps this path ran itself." : ""}
      </p>
      <p>{timeLine(receipt.milliseconds)}</p>
    </Section>
  );
}

interface SectionsProps {
  readonly receipt: Receipt;
  readonly run: RunView;
  readonly decided: Decided;
  readonly onDecided: (memoryIds: readonly string[], keep: boolean) => void;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}

/** The whole receipt. `notes` of the agents are kept or dropped here, one by one or all at once. */
export function Sections({ receipt: told, run: as, decided, onDecided, onPlace }: SectionsProps) {
  const result = useResult(as);
  const hasResult = isOver(as) && (result.value !== null || result.problem === null);
  const [receipt, run] = [shownReceipt(told), shownRun(as)];
  const notes = receipt.decisions.filter(({ by }) => by !== "person");
  const dropped = droppedLine(receipt);
  return (
    <div className="flex flex-col text-sm">
      {isOver(as) ? <Came run={as} onPlace={onPlace} /> : null}
      <NotProved told={told} as={as} />
      <Proved receipt={receipt} />
      <Asked receipt={receipt} run={run} />
      <Done told={told} as={as} receipt={receipt} hasFiles={!hasResult} />
      <Decisions told={told} as={as} receipt={receipt} />
      <Permissions {...receipt} />
      <Section title="Notes from the agents">
        {notes.length === 0 && dropped !== null ? null : (
          <Notes notes={notes} decided={decided} onDecided={onDecided} />
        )}
        {dropped === null ? null : <p className="text-muted-foreground">{dropped}</p>}
      </Section>
      <Cost receipt={receipt} run={run} />
    </div>
  );
}
