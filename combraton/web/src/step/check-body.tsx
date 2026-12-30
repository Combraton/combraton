import { asSentence, type Step } from "@combraton/drawing";
import type { StepDetails, StepView } from "@combraton/drawing/views";
import { type ReactNode, useState } from "react";

import { EndedOutput } from "../output/ended-output.tsx";
import { useHolding } from "../output/held.ts";
import { LiveOutput } from "../output/live-output.tsx";
import { useCheckNow } from "../output/use-check-now.ts";
import { CommandBox } from "../parts/command-box.tsx";
import { useStepDetails, Waiting } from "./details.tsx";
import { RoundPicker } from "./rounds.tsx";

type Command = NonNullable<StepDetails["command"]>;

function HowItEnded({ exitCode }: Pick<Command, "exitCode">) {
  const words =
    exitCode === null ? "It did not run to its end" : `It ended with exit code ${exitCode}`;
  return (
    <p className={exitCode === 0 ? "text-muted-foreground" : "font-semibold text-error"}>
      {asSentence(words)}
    </p>
  );
}

// The command stands over its lines and does not scroll with them.
function Head({ command, children }: { readonly command: string; readonly children: ReactNode }) {
  return (
    <div className="flex max-h-40 shrink-0 flex-col gap-1.5 overflow-auto px-4 pt-2.5 pb-2.5 text-xs">
      <CommandBox>{command}</CommandBox>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 empty:hidden">
        {children}
      </div>
    </div>
  );
}

/** A check: its command, how it ended or that it works, and what it prints, in the round looked at. */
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
  const isWorking = view.state === "working" && round === null;
  const following = useCheckNow({ runId, stepId: view.stepId, round: view.round }, isWorking);
  // The command can end a moment before the step does.
  const news = `${view.round} ${view.state} ${following.atWork === null}`;
  const answered = useStepDetails(runId, view.stepId, news, round);
  // Until the answer for a new round is here, the last one tells of the round before, also when the new
  // one is over already. A step that ran on the first path has no round here.
  const isOld = !view.reused && (answered.value?.round ?? 0) < (round ?? view.round);
  const details = isOld ? null : answered.value;
  const command = details?.command ?? null;
  const isLive = isWorking && (command === null || following.atWork !== null);
  const key = `${runId} ${round ?? view.round}`;
  const holding = useHolding(key);
  const choose = (next: number | null) => {
    holding.letGo(false);
    setRound(next);
  };
  return (
    <div className="flex min-h-64 flex-1 flex-col">
      <Head command={command?.command ?? step.command}>
        {command === null || isLive ? null : <HowItEnded exitCode={command.exitCode} />}
        <RoundPicker rounds={view.round} chosen={round} onChoose={choose} />
      </Head>
      {/* Who reads further up keeps their place at the end of the command, and goes on by themselves. */}
      {isLive || holding.lines !== null ? (
        <LiveOutput key={key} {...{ following, holding }} isOver={!isLive} />
      ) : command !== null ? (
        <EndedOutput key={key} command={command} takeFocus={holding.hadKeyboard} />
      ) : (
        <div className="px-4 py-2 text-sm text-muted-foreground">
          {details === null ? <Waiting answered={answered} /> : "It did not run in this round."}
        </div>
      )}
    </div>
  );
}
