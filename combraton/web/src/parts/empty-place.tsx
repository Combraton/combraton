import type { ReactNode } from "react";

/** A place with nothing in it, and a plain sentence that says so. */
export function EmptyPlace({ children }: { readonly children: ReactNode }) {
  return (
    <p className="m-auto max-w-md p-6 text-center text-sm text-muted-foreground">{children}</p>
  );
}
