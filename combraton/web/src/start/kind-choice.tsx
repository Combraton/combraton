import { BotIcon } from "lucide-react";

import { Choice } from "../parts/choice.tsx";
import { DrawingIcon } from "../parts/drawing-icon.tsx";

/** What the message box starts: a chat with one agent, or a drawing with several steps. */
export type StartKind = "agent" | "workflow";

/** The small choice in the message box between one agent and a workflow. */
export function KindChoice({
  kind,
  onChange,
}: {
  readonly kind: StartKind;
  readonly onChange: (kind: StartKind) => void;
}) {
  return (
    <Choice
      label="Who works on it"
      value={kind}
      onChange={onChange}
      options={[
        { value: "agent", label: "One agent", icon: <BotIcon aria-hidden /> },
        { value: "workflow", label: "Workflow", icon: <DrawingIcon /> },
      ]}
    />
  );
}
