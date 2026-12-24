import { MessageSquareIcon } from "lucide-react";

import { Choice } from "./choice.tsx";
import { DrawingIcon } from "./drawing-icon.tsx";

/** The switch in every header between the two views of the same work. */
export function ViewSwitch({
  view,
  noChat,
  onChange,
}: {
  readonly view: "chat" | "drawing";
  /** Why there is no chat to go to. */
  readonly noChat?: string | undefined;
  readonly onChange: (view: "chat" | "drawing") => void;
}) {
  return (
    <Choice
      label="How to show this work"
      value={view}
      onChange={onChange}
      options={[
        { value: "chat", label: "Chat", icon: <MessageSquareIcon aria-hidden />, whyNot: noChat },
        { value: "drawing", label: "Drawing", icon: <DrawingIcon /> },
      ]}
    />
  );
}
