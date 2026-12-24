import { EmptyPlace, ProblemNote } from "../parts/index.ts";
import type { Start } from "./use-start.ts";

/** Above the message box: who draws, or which template to use. Send in the box calls `draw`. */
export function StartPanel({ start }: { readonly projectId: string; readonly start: Start }) {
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
