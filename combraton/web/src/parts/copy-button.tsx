import { CopyIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { useHost } from "../host.ts";
import { Button } from "./button.tsx";

/** Copies a text, and says beside itself whether that worked. */
export function CopyButton({
  text,
  label,
  denied,
  isMain = false,
  children,
}: {
  readonly text: () => string;
  /** What is copied, where the button itself does not say it. */
  readonly label?: string;
  /** What to do when the browser does not allow it. */
  readonly denied: string;
  readonly isMain?: boolean;
  readonly children?: ReactNode;
}) {
  const { copyText } = useHost();
  const [said, setSaid] = useState("");
  const copy = () =>
    void copyText(text()).then(
      () => setSaid("Copied."),
      () => setSaid(`The browser did not allow copying. ${denied}`),
    );
  return (
    <>
      <Button
        look={isMain ? "main" : "normal"}
        size={isMain ? "normal" : "small"}
        aria-label={label}
        onClick={copy}
      >
        <CopyIcon aria-hidden />
        {children}
      </Button>
      <span role="status" className="text-xs text-muted-foreground empty:hidden">
        {said}
      </span>
    </>
  );
}
