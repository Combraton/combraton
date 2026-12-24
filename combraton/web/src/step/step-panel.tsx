import type { RunView, WorkView } from "@combraton/drawing/views";

import { useHost, type WorkPlace } from "../host.ts";
import { EmptyPlace } from "../parts/index.ts";
import { stepName } from "../work/reading.ts";
import { SidePanel } from "../work/side-panel.tsx";

/** What a click on a card opens once the drawing has run: the brief, the result, the changed files and the step's chat. */
export function StepPanel({
  work,
  run,
  stepId,
  onClose,
}: {
  readonly work: WorkView;
  /** `null` while the drawing has not run. */
  readonly run: RunView | null;
  readonly stepId: string;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  readonly onClose: () => void;
}) {
  const { StepChat } = useHost();
  const chatId = run?.steps.find((step) => step.stepId === stepId)?.chatId ?? null;
  return (
    <SidePanel title={stepName(run?.workflow ?? work.workflow, stepId)} onClose={onClose}>
      <div className="border-b">
        <EmptyPlace>The details of the step come here.</EmptyPlace>
      </div>
      {chatId === null ? null : (
        <div className="flex min-h-0 flex-1 flex-col">
          <StepChat key={chatId} chatId={chatId} />
        </div>
      )}
    </SidePanel>
  );
}
