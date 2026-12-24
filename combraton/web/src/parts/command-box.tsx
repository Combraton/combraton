import type { ReactNode } from "react";

/** A command as it is typed: its line breaks and gaps stay, and nothing of it is cut. */
export function CommandBox({ children }: { readonly children: ReactNode }) {
  return (
    <code className="rounded-lg border bg-muted/48 px-2 py-1.5 font-mono text-xs break-all whitespace-pre-wrap">
      {children}
    </code>
  );
}
