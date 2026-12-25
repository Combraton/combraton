import type { CheckResult, Workflow } from "@combraton/drawing";
import type { PathName } from "@combraton/drawing/views";
import { useState } from "react";

import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { Dialog } from "../parts/dialog.tsx";
import { MakeTemplate } from "../templates/make-template.tsx";
import { ReviewTemplate } from "../templates/review-template.tsx";

interface TemplateProps {
  readonly projectId: string;
  readonly workflow: Workflow;
  /** The path whose drawing it is, where the other path has another one. */
  readonly whose?: PathName | null;
}

const whoseWords: Readonly<Record<PathName, string>> = {
  first: "This is the drawing of the first path. The new path has another one.",
  second: "This is the drawing of the new path. The first path has another one.",
};

// The same steps as on the page of templates: what differs each time, a look at it, and its name.
function TemplateDialog({
  projectId,
  workflow,
  whose,
  onClose,
}: TemplateProps & {
  readonly onClose: () => void;
}) {
  const { openProject } = useHost();
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [found, setFound] = useState<CheckResult | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  return (
    <Dialog title="Save as template" wide onClose={onClose}>
      <div className="min-h-0 overflow-auto">
        {whose && saved === null ? <p className="mb-3 text-sm">{whoseWords[whose]}</p> : null}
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
export function SaveAsTemplate(props: TemplateProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="small" onClick={() => setOpen(true)}>
        Save as template
      </Button>
      {open ? <TemplateDialog {...props} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
