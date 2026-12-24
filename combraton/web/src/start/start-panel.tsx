import { EmptyPlace, ProblemNote } from "../parts/index.ts";
import type { Start } from "./use-start.ts";

/** Above the message box: who draws, or which template to use. */
export function StartPanel({
  start,
}: {
  readonly projectId: string;
  readonly start: Start;
  /** The same as Send in the box. The box cannot send while it is empty, as for a template. */
  readonly onDraw: () => void;
}) {
  return (
    <section
      aria-label="New workflow"
      className="mb-2 flex flex-col gap-2 rounded-xl border bg-card p-3 text-card-foreground"
    >
      <EmptyPlace>
        {start.sending
          ? "Sending your goal…"
          : "Say what you want to reach. The choice of agent and template comes here."}
      </EmptyPlace>
      {start.problem === null ? null : <ProblemNote problem={start.problem} />}
    </section>
  );
}
