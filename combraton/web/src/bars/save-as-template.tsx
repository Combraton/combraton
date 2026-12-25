import type { CheckResult, Workflow } from "@combraton/drawing";
import { useState } from "react";

import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { Dialog } from "../parts/dialog.tsx";
import { MakeTemplate } from "../templates/make-template.tsx";
import { ReviewTemplate } from "../templates/review-template.tsx";

// The same steps as on the page of templates: what differs each time, a look at it, and its name.
function TemplateDialog({
  projectId,
  workflow,
  onClose,
}: {
  readonly projectId: string;
  readonly workflow: Workflow;
  readonly onClose: () => void;
}) {
  const { openProject } = useHost();
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [found, setFound] = useState<CheckResult | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  return (
    <Dialog title="Save as template" wide onClose={onClose}>
      <div className="min-h-0 overflow-auto">
        {saved !== null ? (
          <p role="status" className="text-sm">
            Saved “{saved}”.
          </p>
        ) : found ? (
          <ReviewTemplate
            projectId={projectId}
            found={found}
            onBack={() => setFound(null)}
            onSaved={setSaved}
          />
        ) : (
          <MakeTemplate {...{ workflow, picked }} onPick={setPicked} onFound={setFound} />
        )}
      </div>
      <div className="flex justify-end gap-2">
        {saved === null ? null : (
          <Button onClick={() => openProject(projectId, "templates")}>See the templates</Button>
        )}
        <Button onClick={onClose}>Close</Button>
      </div>
    </Dialog>
  );
}

/** Keeps a drawing for the next piece of work. The drawing itself stays as it is. */
export function SaveAsTemplate({
  projectId,
  workflow,
}: {
  readonly projectId: string;
  readonly workflow: Workflow;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="small" onClick={() => setOpen(true)}>
        Save as template
      </Button>
      {open ? (
        <TemplateDialog projectId={projectId} workflow={workflow} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}
