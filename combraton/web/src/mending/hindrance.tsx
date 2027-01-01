// What stands in the way of a proposal: why only a part of it can be done, or why the last press did nothing.
import { keysHidden } from "@combraton/drawing";
import type { Proposal } from "@combraton/drawing/views";
import { TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { Sending } from "../use-send.ts";
import type { ProposalNow, Way } from "./use-proposal.ts";

const words: Readonly<Record<Way, Readonly<Record<"none" | "part" | "refused" | "now", string>>>> =
  {
    apply: {
      none: "This cannot be done now.",
      part: "Only a part of this can still be done.",
      refused: "Not applied.",
      now: "What stands here now is what Apply would do.",
    },
    takeBack: {
      none: "This cannot be taken back.",
      part: "Only a part of this can still be taken back.",
      refused: "Not taken back.",
      now: "What stands here now is what Take it back would do.",
    },
  };

function Banner({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <div
      role="alert"
      className="flex gap-2 border-b border-warning bg-warning/8 last:border-b-0 px-3.5 py-2.5 text-[0.8125rem] leading-4.5"
    >
      <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-warning-foreground" />
      <div className="flex min-w-0 flex-col gap-0.5 wrap-anywhere">
        <p className="text-sm leading-5 font-semibold">{title}</p>
        {children}
      </div>
    </div>
  );
}

/** Whether the server said no, and so did nothing. After any other failure nobody knows it here. */
export const isRefusal = ({ problem }: Sending): boolean =>
  problem?.reason === "notNow" || problem?.reason === "cannotRun";

/** Whether nothing has happened yet, as far as this page knows. */
export const isUntouched = ({
  way,
  value,
  pressing,
}: Pick<ProposalNow, "way" | "value" | "pressing">): boolean =>
  (value?.state ?? "open") === (way === "apply" ? "open" : "applied") &&
  !pressing.sent &&
  (pressing.problem === null || isRefusal(pressing));

/** Why it is not all of the proposal, or why the last press did nothing. Nothing when neither is so. */
export function Hindrance({
  proposal: { can, cannot, state },
  now: { way, pressing },
}: {
  readonly proposal: Proposal;
  readonly now: Pick<ProposalNow, "way" | "pressing">;
}) {
  if (state === "unknown") {
    return <Banner title="Nobody knows whether this was done.">Look at the log.</Banner>;
  }
  const say = words[way];
  const { problem } = pressing;
  const refused = isRefusal(pressing) && problem ? keysHidden(problem.message) : null;
  if (refused === null) {
    return cannot === null ? null : (
      <Banner title={can === null ? say.none : say.part}>
        <p>
          {cannot.message} {cannot.nextAction}
        </p>
      </Banner>
    );
  }
  return (
    <Banner title={say.refused}>
      <p>{refused}</p>
      {cannot === null && can !== null ? <p>{say.now}</p> : null}
      {cannot === null ? null : (
        <p>
          {cannot.message === refused ? null : `${cannot.message} `}
          {cannot.nextAction}
        </p>
      )}
    </Banner>
  );
}
