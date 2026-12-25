import { CopyIcon } from "lucide-react";
import { useState } from "react";

import { useCalls } from "../calls.ts";
import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { Dialog } from "../parts/dialog.tsx";
import { debugReport, type ReportFacts } from "./debug-report.ts";

type Said = "nothing" | "copied" | "failed";

const words: Readonly<Record<Said, string>> = {
  nothing: "Copy",
  copied: "Copied",
  failed: "Could not copy",
};

// Nothing leaves before the person has seen it. No list of what to hide is complete.
/** Shows a report to read, change and copy. */
export function ReportDialog({
  report,
  onClose,
}: {
  readonly report: string;
  readonly onClose: () => void;
}) {
  const { copyText } = useHost();
  const [text, setText] = useState(report);
  const [said, setSaid] = useState<Said>("nothing");
  const copy = () =>
    void copyText(text).then(
      () => setSaid("copied"),
      () => setSaid("failed"),
    );
  return (
    <Dialog title="Copy for debugging" onClose={onClose}>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Read it before you share it
        <textarea
          value={text}
          rows={16}
          spellCheck={false}
          onChange={(event) => {
            setText(event.target.value);
            setSaid("nothing");
          }}
          className="rounded-lg border border-input bg-popover px-2.5 py-1.5 font-mono text-xs font-normal outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </label>
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>Close</Button>
        <Button look="main" onClick={copy}>
          <span aria-live="polite">{words[said]}</span>
        </Button>
      </div>
    </Dialog>
  );
}

/** Writes a report about one step, with the newest of what the server knows, to read and copy. */
export function CopyReport({
  runId,
  stepId,
  facts,
}: {
  readonly runId: string;
  readonly stepId: string;
  readonly facts: Omit<ReportFacts, "brief" | "command" | "home">;
}) {
  const { stepDetails } = useCalls();
  const { homeFolder } = useHost();
  const [report, setReport] = useState<string | null>(null);
  const write = async () => {
    const details = await stepDetails({ runId, stepId, round: null }).catch(() => null);
    const brief = details?.brief ?? null;
    const command = details?.command ?? null;
    setReport(debugReport({ ...facts, brief, command, home: homeFolder }));
  };
  return (
    <>
      <Button size="small" wraps onClick={() => void write()}>
        <CopyIcon aria-hidden />
        Copy for debugging
      </Button>
      {report === null ? null : <ReportDialog report={report} onClose={() => setReport(null)} />}
    </>
  );
}
