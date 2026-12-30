import { CommandText } from "./command-text.tsx";

/** A command as it is typed: its line breaks and gaps stay, and nothing of it is cut. */
export function CommandBox({
  children,
  bold,
}: {
  readonly children: string;
  /** The places of the words that stand out. */
  readonly bold?: ReadonlySet<number>;
}) {
  return (
    <code
      tabIndex={-1}
      className="outline-none focus:ring-2 focus:ring-ring focus:ring-inset rounded-lg border bg-muted/48 px-2 py-1.5 font-mono text-xs wrap-anywhere whitespace-pre-wrap"
    >
      <CommandText bold={bold}>{children}</CommandText>
    </code>
  );
}
