import { CopyIcon } from "lucide-react";
import { useState } from "react";

import { type Calls, useCalls } from "../calls.ts";
import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { ReportDialog } from "../step/copy-report.tsx";
import { lastFailed, type RunFacts, runReport } from "./run-report.ts";

type Known = Pick<RunFacts, "lines" | "output">;

// All of the output, because a part that was cut off may hold a secret that nobody can see any more.
async function wholeOutput(
  { stepDetails }: Calls,
  runId: string,
  lines: NonNullable<Known["lines"]>,
) {
  const failed = lastFailed(lines);
  if (failed === undefined || failed.missing === 0) return failed?.output ?? "";
  const { stepId, round } = failed;
  return (await stepDetails({ runId, stepId, round })).command?.output ?? null;
}

async function askFor(calls: Calls, runId: string): Promise<Known> {
  const lines = await calls.runLog({ runId }).then(
    (log) => log.lines,
    () => null,
  );
  if (lines === null) return { lines, output: null };
  return { lines, output: await wholeOutput(calls, runId, lines).catch(() => null) };
}

/** Writes a report about the whole run, with the newest of what the server knows, to read and copy. */
export function CopyRun({ work, run }: Pick<RunFacts, "work" | "run">) {
  const { homeFolder: home, versions } = useHost();
  const calls = useCalls();
  const [report, setReport] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const agents = run.workflow.steps.flatMap((step) => ("agent" in step ? [step.agent] : []));
  const write = async () => {
    if (isBusy) return;
    setIsBusy(true);
    const known = await askFor(calls, run.runId);
    const all = agents.length === 0 ? [versions(null)] : agents.map((agent) => versions(agent));
    setReport(runReport({ work, run, ...known, versions: [...new Set(all)].join("; "), home }));
    setIsBusy(false);
  };
  return (
    <>
      <Button size="small" aria-disabled={isBusy} onClick={() => void write()}>
        <CopyIcon aria-hidden />
        Copy for debugging
      </Button>
      {report === null ? null : <ReportDialog report={report} onClose={() => setReport(null)} />}
    </>
  );
}
