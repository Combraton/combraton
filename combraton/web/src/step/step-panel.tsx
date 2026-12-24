import type { RunView, WorkView } from "@combraton/drawing/views";

import { useHost, type WorkPlace } from "../host.ts";
import { EmptyPlace } from "../parts/index.ts";
import { SidePanel } from "../work/side-panel.tsx";

/** What a click on a card opens: the brief, the result, the changed files and the step's chat. */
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
  const steps = (run?.workflow ?? work.workflow)?.steps ?? [];
  const name = steps.find((step) => step.id === stepId)?.name ?? "This step";
  const chatId = run?.steps.find((step) => step.stepId === stepId)?.chatId ?? null;
  return (
    <SidePanel title={name} onClose={onClose}>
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
