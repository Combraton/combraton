// What the person allowed for the whole run, and each yes that the app gave because of it.
import { byItself, howOften, showCommand } from "@combraton/drawing";
import type { AllowedForRun, RunView } from "@combraton/drawing/views";

import { useCalls } from "../calls.ts";
import { breakButtons, Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useSend } from "../use-send.ts";

const codeLook = "font-mono text-xs wrap-anywhere whitespace-pre-wrap text-foreground";

/** The commands that the app allowed this step by itself. Nothing when there are none. */
export function ByItself({ run, stepId }: { readonly run: RunView; readonly stepId: string }) {
  const all = (run.allowedByItself ?? []).filter((one) => one.stepId === stepId);
  if (all.length === 0) return null;
  return (
    <ul className="flex flex-col gap-1 text-[0.8125rem] text-muted-foreground">
      {all.map(({ command, at }) => (
        <li key={command}>
          {byItself} <code className={codeLook}>{showCommand(command)}</code>
          {howOften(at.length)}
        </li>
      ))}
    </ul>
  );
}

function Allowed({ runId, allowed }: { readonly runId: string; readonly allowed: AllowedForRun }) {
  const { takeBackPermission } = useCalls();
  const sending = useSend();
  const { requestId, folder } = allowed;
  const command = showCommand(allowed.command);
  return (
    <li className="flex flex-col gap-1.5">
      <div className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-col rounded-lg border bg-muted px-2.5 py-1.5">
          <code className={codeLook}>{command}</code>
          <span className="text-xs wrap-anywhere text-muted-foreground">
            in {showCommand(folder)}
          </span>
        </div>
        <Button
          size="small"
          aria-label={`Take back: ${command}`}
          disabled={sending.off}
          onClick={() => void sending.send(() => takeBackPermission({ runId, requestId }))}
        >
          Take back
        </Button>
      </div>
      {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
    </li>
  );
}

/** In the panel of a step: what was allowed here by itself, and what the person can take back. */
export function Permissions({ run, stepId }: { readonly run: RunView; readonly stepId: string }) {
  const { runId, allowedForRun = [], allowedByItself = [] } = run;
  const isHere = allowedByItself.some((one) => one.stepId === stepId);
  if (allowedForRun.length === 0 && !isHere) return null;
  return (
    <div className={`flex flex-col gap-2 px-4 pt-1 pb-3 ${breakButtons}`}>
      <ByItself run={run} stepId={stepId} />
      {allowedForRun.length === 0 ? null : (
        <section aria-label="Allowed for this run" className="flex flex-col gap-1.5">
          <h3 className="text-[0.8125rem] font-semibold">Allowed for this run</h3>
          <ul className="flex flex-col gap-1.5">
            {allowedForRun.map((allowed) => (
              <Allowed key={allowed.requestId} runId={runId} allowed={allowed} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
