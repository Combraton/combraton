// What stands in the log where lines are not loaded, so that nobody takes the log for more than it is.

const look = "flex flex-wrap items-center gap-x-2 py-1.5 text-xs text-muted-foreground";

const coming = (name: string) => `Loading the lines of "${name}"…`;

const words = {
  closed: coming,
  loading: coming,
  there: () => "",
  failed: (name: string) =>
    `The lines of "${name}" could not be loaded. The app tries again by itself.`,
  deleted: (name: string) => `The chat of "${name}" was deleted, so its lines are gone.`,
} as const;

/** Stands for the chat of the step `name`, of which no line is loaded. */
export function NoLinesYet({
  name,
  state,
}: {
  readonly name: string;
  readonly state: keyof typeof words;
}) {
  return <p className={look}>{words[state](name)}</p>;
}

/** Says how many lines of the step `name` are held back here, and asks for more of them. */
export function LinesHeldBack({
  name,
  count,
  page,
  state,
  onMore,
}: {
  readonly name: string;
  /** `null` when nobody knows how many. */
  readonly count: number | null;
  /** So many come at once. */
  readonly page: number;
  readonly state: "idle" | "busy" | "failed";
  readonly onMore: () => void;
}) {
  const lines = count === null ? "Earlier lines" : count === 1 ? "1 line" : `${count} lines`;
  const more = count !== null && count > page ? `Load ${page} more` : "Load them";
  return (
    <div className={look}>
      <span>{`${lines} of "${name}" ${count === 1 ? "is" : "are"} not loaded.`}</span>
      <button
        type="button"
        disabled={state === "busy"}
        onClick={onMore}
        className="cursor-pointer rounded-sm font-semibold text-foreground underline underline-offset-3 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:opacity-64"
      >
        {state === "busy" ? "Loading…" : more}
      </button>
      <span role="status">{state === "failed" ? "That did not work. Try again." : ""}</span>
    </div>
  );
}
