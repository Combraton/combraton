// oxlint-disable effecttsgo/global-date -- Screen code with no Effect runtime.
import type { ReactNode } from "react";

const clock = (at: string) => new Date(at).toLocaleTimeString("en-GB");

/** One line of the log: when, who, and what. A narrow page puts what happened below the other two. */
export function LogRow({
  at,
  who,
  wrong = false,
  children,
}: {
  /** `null` for what happens just now. */
  readonly at: string | null;
  readonly who: ReactNode;
  /** It went wrong. The line says so in words too. */
  readonly wrong?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[4.25rem_minmax(0,11.25rem)_minmax(0,1fr)] items-start gap-x-2 rounded-lg py-px @max-[38.75rem]:grid-cols-[4.25rem_minmax(0,1fr)] @max-[38.75rem]:pb-1.5">
      {at === null ? (
        <span className="text-xs leading-6.5 font-semibold text-info-foreground">Now</span>
      ) : (
        <time dateTime={at} className="font-mono text-xs leading-6.5 text-muted-foreground">
          {clock(at)}
        </time>
      )}
      {who}
      <div
        data-wrong={wrong || undefined}
        className="min-w-0 rounded-md text-[0.84375rem] data-wrong:bg-error-surface @max-[38.75rem]:col-span-2"
      >
        {children}
      </div>
    </div>
  );
}
