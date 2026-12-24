import type { Step } from "@combraton/drawing";
import type { StepDetails, StepView } from "@combraton/drawing/views";
import { useRef, useState } from "react";

import { Part } from "./step-plan.tsx";
import { useStepDetails, Waiting } from "./details.tsx";
import { failingLine } from "./output.ts";
import { RoundPicker } from "./rounds.tsx";
import { WentWrong } from "./went-wrong.tsx";

type Command = NonNullable<StepDetails["command"]>;

const commandLook = "rounded-lg border bg-muted/48 px-2 py-1.5 font-mono text-xs wrap-anywhere";

function howItEnded({ exitCode }: Command): string {
  return exitCode === null
    ? "The command did not run to its end."
    : `It ended with exit code ${exitCode}.`;
}

// The whole output, with the line that says what failed marked and in reach of one click.
function Ended({ command }: { readonly command: Command }) {
  const failed = command.exitCode !== 0;
  const at = failed ? failingLine(command.output) : null;
  const line = useRef<HTMLSpanElement>(null);
  const toLine = () => {
    line.current?.scrollIntoView({ block: "center" });
    line.current?.focus();
  };
  const lines = command.output === "" ? ["Nothing was printed."] : command.output.split("\n");
  return (
    <>
      {failed ? (
        <WentWrong
          sentence={howItEnded(command)}
          // With no line to go to, the end of the output stands here: it says most.
          output={at === null ? command.output : null}
          go={at === null ? null : { words: "Go to the failing line", to: toLine }}
        />
      ) : null}
      <Part title="Command">
        <code className={commandLook}>{command.command}</code>
        {failed ? null : <p className="text-xs text-muted-foreground">{howItEnded(command)}</p>}
      </Part>
      <Part title="Output">
        <pre className="rounded-lg border bg-muted/48 p-2 font-mono text-xs whitespace-pre-wrap wrap-anywhere">
          {lines.map((text, index) => (
            <span
              // oxlint-disable-next-line react/no-array-index-key -- lines of one output never move
              key={index}
              ref={index === at ? line : undefined}
              tabIndex={index === at ? -1 : undefined}
              data-failing={index === at ? "" : undefined}
              className={index === at ? "block bg-error/16 outline-none" : "block min-h-4"}
            >
              {text}
            </span>
          ))}
        </pre>
      </Part>
    </>
  );
}

/** A check: its command, how it ended and what it printed, in the round the person looks at. */
export function CheckBody({
  runId,
  view,
  step,
}: {
  readonly runId: string;
  readonly view: StepView;
  readonly step: Extract<Step, { kind: "check" }>;
}) {
  const [round, setRound] = useState<number | null>(null);
  const answered = useStepDetails(runId, view.stepId, `${view.round} ${view.state}`, round);
  const command = answered.value?.command;
  const running = view.state === "working" && round === null;
  return (
    <>
      <RoundPicker rounds={view.round} chosen={round} onChoose={setRound} />
      {answered.value === null ? (
        <Waiting answered={answered} />
      ) : command ? (
        <Ended command={command} />
      ) : (
        <Part title="Command">
          <code className={commandLook}>{step.command}</code>
          <p className="text-xs text-muted-foreground">
            {running ? "It is running." : "It did not run in this round."}
          </p>
        </Part>
      )}
    </>
  );
}
