// The parts of a receipt, in the order a colleague who was not there needs them.
import type { Receipt, RunView } from "@combraton/drawing/views";
import { type ReactNode, useId } from "react";

import { StateWord } from "../parts/state-word.tsx";
import { answersGiven, doneLines, unfinished } from "./account.ts";
import { type Decided, Notes } from "./notes.tsx";
import { FileNames } from "./take-notes.tsx";
import { branchWords, costWords, counted, timeWords } from "./words.ts";

/** A title on the left and what it says on the right, one below the other in a narrow window. */
function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="grid gap-x-4 gap-y-1 border-t py-3 @xl:grid-cols-[10rem_1fr]"
    >
      <h3 id={id} className="font-semibold">
        {title}
      </h3>
      <div className="flex min-w-0 flex-col gap-2">{children}</div>
    </section>
  );
}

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

function Done({ receipt, run }: { readonly receipt: Receipt; readonly run: RunView }) {
  const lines = doneLines(receipt, run);
  const left = unfinished(run);
  return (
    <Section title="Done">
      {lines.length === 0 ? <p>Nothing was finished.</p> : null}
      <ul className="flex flex-col gap-1">
        {lines.map(({ name, line, takenOver }) => (
          <li key={name}>
            <span className="font-medium">{name}.</span> {line}
            {takenOver ? (
              <span className="text-muted-foreground"> Taken over from the first path.</span>
            ) : null}
          </li>
        ))}
      </ul>
      {left.length === 0 ? null : (
        <ul aria-label="Not finished" className="flex flex-col gap-1">
          {left.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
      {receipt.files.length === 0 ? (
        <p className="text-muted-foreground">No file changed.</p>
      ) : (
        <details>
          <summary className="cursor-pointer text-muted-foreground">
            {counted(receipt.files.length, "file")} changed
          </summary>
          <div className="mt-1">
            <FileNames files={receipt.files} />
          </div>
        </details>
      )}
    </Section>
  );
}

function Proved({ receipt }: { readonly receipt: Receipt }) {
  return (
    <Section title="Proved">
      {receipt.proved.length === 0 ? <p>Nothing. No command passed.</p> : null}
      <ul className="flex flex-col gap-2">
        {receipt.proved.map(({ name, command, line }) => (
          <li key={name} className="flex flex-col gap-0.5">
            <span className="flex flex-wrap items-center gap-2">
              <StateWord word="Passed" tone="proved" />
              <span className="font-medium">{name}</span>
            </span>
            <code className="font-mono text-xs break-all">{command}</code>
            <span className="text-muted-foreground">{line}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function NotProved({ receipt }: { readonly receipt: Receipt }) {
  return (
    <Section title="Not proved">
      {receipt.notProved.length === 0 ? <p>Nothing that we know of.</p> : null}
      <ul className="flex flex-col gap-1">
        {receipt.notProved.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </Section>
  );
}

function Decisions({ receipt, run }: { readonly receipt: Receipt; readonly run: RunView }) {
  const answers = answersGiven(receipt, run);
  const own = receipt.decisions.filter(({ by }) => by === "person");
  return (
    <Section title="Decisions">
      {answers.length + own.length === 0 ? <p>You made no decision on the way.</p> : null}
      <ul className="flex flex-col gap-1">
        {answers.map(({ name, line }) => (
          <li key={name}>
            <span className="font-medium">{name}.</span> {line}
          </li>
        ))}
        {own.map(({ memoryId, text }) => (
          <li key={memoryId}>{text}</li>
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
        Cost: {costWords(receipt)}.{isSecond ? " Only the steps this path ran itself." : ""}
      </p>
      <p>Time: {timeWords(receipt.milliseconds)}.</p>
    </Section>
  );
}

/** The whole receipt. `notes` of the agents are kept or dropped here, one by one or all at once. */
export function Sections({
  receipt,
  run,
  decided,
  onDecided,
}: {
  readonly receipt: Receipt;
  readonly run: RunView;
  readonly decided: Decided;
  readonly onDecided: (memoryIds: readonly string[], keep: boolean) => void;
}) {
  const notes = receipt.decisions.filter(({ by }) => by !== "person");
  return (
    <div className="flex flex-col text-sm">
      <Asked receipt={receipt} run={run} />
      <Done receipt={receipt} run={run} />
      <Proved receipt={receipt} />
      <NotProved receipt={receipt} />
      <Decisions receipt={receipt} run={run} />
      <Section title="Notes from the agents">
        <Notes notes={notes} decided={decided} onDecided={onDecided} />
      </Section>
      <Cost receipt={receipt} run={run} />
    </div>
  );
}
