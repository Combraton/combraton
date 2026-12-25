import type { ChatRound } from "@combraton/drawing/views";
import type { ReactNode } from "react";

/** A round of a step that began because its work was sent back. */
export type RoundBegins = Omit<ChatRound, "messageId">;

type Reason = RoundBegins["reasons"][number];

function reasonWords({ by, name, why }: Reason, isOnly: boolean): string {
  if (by === "you") return "by you";
  if (by === "check") return `because this failed: ${why}`;
  const who = isOnly ? "by the review" : `by “${name}”`;
  return why === "" ? who : `${who}: ${why}`;
}

/**
 * Why a round began: one sentence, and one more for each other step that sent the work back. Without
 * a reason the step looks again at work that was sent back to another one.
 */
export function roundWords({ round, reasons }: RoundBegins): string {
  if (reasons.length === 0) return `Round ${round}, after the fix`;
  const words = reasons.map((reason) => reasonWords(reason, reasons.length === 1));
  const all = words.map((one, index) => (index < words.length - 1 ? one.replace(/\.$/, "") : one));
  return `Round ${round}, sent back ${all.join(". Also ")}`;
}

/** The line in a chat at which a new round begins. `who` names the step where there are several. */
export function RoundDivider({ who, ...begins }: RoundBegins & { readonly who?: ReactNode }) {
  // Each reason has room for its two lines.
  const lines = begins.reasons.length > 1 ? "line-clamp-4" : "line-clamp-2";
  return (
    <p className="flex items-center gap-2.5 pt-2.5 pb-1 text-xs font-bold text-loop before:h-px before:min-w-4 before:flex-1 before:bg-input after:h-px after:min-w-4 after:flex-1 after:bg-input">
      {who}
      <span className={`${lines} min-w-0 text-center wrap-anywhere`}>{roundWords(begins)}</span>
    </p>
  );
}
