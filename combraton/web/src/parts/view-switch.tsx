import { MessageSquareIcon } from "lucide-react";

import { Choice } from "./choice.tsx";
import { DrawingIcon } from "./drawing-icon.tsx";

/** The switch in every header between the two views of the same work. */
export function ViewSwitch({
  view,
  onChange,
  onAgain,
}: {
  /** `null` over the chat of one step, which is neither: "Chat" is that of the whole workflow. */
  readonly view: "chat" | "drawing" | null;
  readonly onChange: (view: "chat" | "drawing") => void;
  /** The view that is on is pressed again: on a page beside the drawing, it leads back to it. */
  readonly onAgain?: (() => void) | undefined;
}) {
  return (
    <Choice
      label="How to show this work"
      value={view}
      onChange={onChange}
      onAgain={onAgain}
      options={[
        { value: "chat", label: "Chat", icon: <MessageSquareIcon aria-hidden /> },
        { value: "drawing", label: "Drawing", icon: <DrawingIcon /> },
      ]}
    />
  );
}
