import { CopyIcon } from "lucide-react";
import { useState } from "react";

import { useCalls } from "../calls.ts";
import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { debugReport, type ReportFacts } from "./debug-report.ts";

type Said = "nothing" | "copied" | "failed";

const words: Readonly<Record<Said, string>> = {
  nothing: "Copy for debugging",
  copied: "Copied",
  failed: "Could not copy",
};

/** Puts a report about one step on the clipboard, with the newest of what the server knows. */
export function CopyReport({
  runId,
  stepId,
  facts,
}: {
  readonly runId: string;
  readonly stepId: string;
  readonly facts: Omit<ReportFacts, "brief" | "command">;
}) {
  const { stepDetails } = useCalls();
  const { copyText } = useHost();
  const [said, setSaid] = useState<Said>("nothing");
  const copy = async () => {
    try {
      const details = await stepDetails({ runId, stepId, round: null }).catch(() => null);
      const brief = details?.brief ?? null;
      await copyText(debugReport({ ...facts, brief, command: details?.command ?? null }));
      setSaid("copied");
    } catch {
      setSaid("failed");
    }
  };
  return (
    <Button size="small" onClick={() => void copy()}>
      <CopyIcon aria-hidden />
      <span aria-live="polite">{words[said]}</span>
    </Button>
  );
}
