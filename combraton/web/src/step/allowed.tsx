// What the person allowed for the whole run, and each yes that the app gave because of it.
import { byItself, howOften, inFolder, showCommand } from "@combraton/drawing";
import type { AllowedForRun, RunView } from "@combraton/drawing/views";

import { useCalls } from "../calls.ts";
import { breakButtons, Button } from "../parts/button.tsx";
import { CommandText } from "../parts/command-text.tsx";
import { keepKeyboard } from "../parts/keep-keyboard.ts";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useSend } from "../use-send.ts";

const codeLook = "font-mono text-xs wrap-anywhere whitespace-pre-wrap text-foreground";

/** The commands that the app allowed this step by itself. Nothing when there are none. */
export function ByItself({ run, stepId }: { readonly run: RunView; readonly stepId: string }) {
  const all = (run.allowedByItself ?? []).filter((one) => one.stepId === stepId);
  if (all.length === 0) return null;
  return (
    <ul className="flex flex-col gap-1 text-[0.8125rem] text-muted-foreground">
      {all.map(({ command, folder, at }) => (
        <li key={`${folder}\n${command}`} className="wrap-anywhere">
          {byItself}{" "}
          <code className={codeLook}>
            <CommandText>{showCommand(command)}</CommandText>
          </code>{" "}
          {inFolder(folder)}
          {howOften(at.length)}
        </li>
      ))}
    </ul>
  );
}

function Allowed({ runId, allowed }: { readonly runId: string; readonly allowed: AllowedForRun }) {
  const { takeBackPermission } = useCalls();
  const sending = useSend();
  const { requestId } = allowed;
  const command = showCommand(allowed.command);
  const where = inFolder(allowed.folder);
  return (
    <li className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-start gap-2">
        {/* Grows with the letters, so that the button goes below when both have no room in a line. */}
        <div className="flex min-w-0 flex-1 basis-48 flex-col rounded-lg border bg-muted px-2.5 py-1.5">
          <code className={codeLook}>
            <CommandText>{command}</CommandText>
          </code>
          <span className="text-xs wrap-anywhere text-muted-foreground">{where}</span>
        </div>
        <Button
          size="small"
          aria-label={`Take back: ${command} ${where}`}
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
  const isEmpty = allowedForRun.length === 0 && !isHere;
  return (
    // Stays when the last one is taken back, so that the keyboard is still in the panel then.
    <div
      ref={keepKeyboard}
      tabIndex={-1}
      className={`flex flex-col gap-2 outline-none ${isEmpty ? "" : "px-4 pt-1 pb-3"} ${breakButtons}`}
    >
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
