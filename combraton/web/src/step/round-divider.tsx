import type { ReactNode } from "react";

/** A round of a step that began because its work was sent back, or "fix" when it looks at it again. */
export interface RoundBegins {
  readonly round: number;
  readonly by: "review" | "check" | "you" | "fix";
  /** What the review wants changed, or the command that failed. */
  readonly why: string;
}

/** Why a round began, in one sentence. */
export function roundWords({ round, by, why }: RoundBegins): string {
  if (by === "fix") return `Round ${round}, after the fix`;
  const start = `Round ${round}, sent back`;
  if (by === "you") return `${start} by you`;
  if (by === "check") return `${start} because this failed: ${why}`;
  return why === "" ? `${start} by the review` : `${start} by the review: ${why}`;
}

/** The line in a chat at which a new round begins. `who` names the step where there are several. */
export function RoundDivider({ who, ...begins }: RoundBegins & { readonly who?: ReactNode }) {
  return (
    <p className="flex items-center gap-2.5 pt-2.5 pb-1 text-xs font-bold text-loop before:h-px before:min-w-4 before:flex-1 before:bg-input after:h-px after:min-w-4 after:flex-1 after:bg-input">
      {who}
      <span className="line-clamp-2 min-w-0 text-center wrap-anywhere">{roundWords(begins)}</span>
    </p>
  );
}
