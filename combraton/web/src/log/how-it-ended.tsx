import { duration } from "../step/times.ts";

interface End {
  /** `null` when nobody knows it. */
  readonly exitCode: number | null;
  readonly milliseconds: number | null;
}

interface Edit {
  readonly file?: string;
  readonly added?: number | undefined;
  readonly removed?: number | undefined;
}

/** What `HowItEnded` shows, for a label that is read out in its place. */
export const endInWords = ({ exitCode, milliseconds }: End): string =>
  [
    ...(exitCode === null ? [] : [`exit ${exitCode}`]),
    ...(milliseconds === null ? [] : [duration(milliseconds)]),
  ].join(", ");

/** What `LinesChanged` shows, for a label that is read out in its place. */
export const editInWords = ({ file, added, removed = 0 }: Edit): string =>
  [
    ...(file === undefined ? [] : [file]),
    ...(added === undefined
      ? []
      : [`${added} ${added === 1 ? "line" : "lines"} added, ${removed} removed`]),
  ].join(", ");

/** How a command ended and how long it took. The code 0 is grey: only a check that passed is green. */
export function HowItEnded({ exitCode, milliseconds }: End) {
  const bad = exitCode !== null && exitCode !== 0;
  const look = bad ? "border-error text-error-foreground" : "border-input text-muted-foreground";
  return (
    <>
      {exitCode === null ? null : (
        <span
          className={`shrink-0 rounded-[0.3125rem] border px-1.25 font-mono text-xs whitespace-nowrap ${look}`}
        >
          exit {exitCode}
        </span>
      )}
      {milliseconds === null ? null : (
        <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground">
          {duration(milliseconds)}
        </span>
      )}
    </>
  );
}

/** Stands at a line that was still at work when its step was over. */
export function NeverEnded() {
  return <span className="text-xs text-muted-foreground">It did not end.</span>;
}

/**
 * What an edit changed, with how many lines it put in and took out where somebody counted. A long
 * path takes several rows, or is cut short when there is only one.
 */
export function LinesChanged({
  file,
  added,
  removed = 0,
  inOneRow = false,
}: Edit & { readonly inOneRow?: boolean }) {
  return (
    <span className={`min-w-0 font-mono text-xs ${inOneRow ? "flex gap-1.5" : "wrap-anywhere"}`}>
      {file === undefined ? null : (
        <span className={`text-soft ${inOneRow ? "truncate" : ""}`}>{file} </span>
      )}
      {added === undefined ? null : (
        <span className="whitespace-nowrap">
          <span className="text-success-foreground">+{added}</span>{" "}
          <span className="text-error-foreground">−{removed}</span>
        </span>
      )}
    </span>
  );
}
