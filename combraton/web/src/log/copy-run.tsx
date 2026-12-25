import { CopyIcon } from "lucide-react";
import { useState } from "react";

import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { ReportDialog } from "../step/copy-report.tsx";
import { type RunFacts, runReport } from "./run-report.ts";

/** Writes a report about the whole run, to read and copy. */
export function CopyRun(facts: Pick<RunFacts, "work" | "run" | "lines">) {
  const { homeFolder, versions } = useHost();
  const [report, setReport] = useState<string | null>(null);
  const agents = facts.run.workflow.steps.flatMap((step) => ("agent" in step ? [step.agent] : []));
  const write = () => {
    const all = agents.length === 0 ? [versions(null)] : agents.map((agent) => versions(agent));
    const text = [...new Set(all)].join("; ");
    setReport(runReport({ ...facts, versions: text, home: homeFolder }));
  };
  return (
    <>
      <Button size="small" wraps onClick={write}>
        <CopyIcon aria-hidden />
        Copy for debugging
      </Button>
      {report === null ? null : <ReportDialog report={report} onClose={() => setReport(null)} />}
    </>
  );
}
