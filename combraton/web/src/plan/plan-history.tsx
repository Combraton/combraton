import type { WorkView } from "@combraton/drawing/views";
import { use } from "react";

import { OpenProposalContext } from "../mending/open-proposal.tsx";
import { ProposalsNotRead, WhatItDid } from "../mending/what-it-did.tsx";
import { useNow } from "../parts/use-now.ts";
import { WholeName } from "../parts/whole-name.tsx";
import { dayWords } from "../sidebar/time-words.ts";
import { type PlanEvent, planEvents } from "./history.ts";
import { PlanPart } from "./plan-part.tsx";

const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

// The time of today, and the day of everything before.
function When({ at }: Pick<PlanEvent, "at">) {
  const now = useNow(false);
  if (at === null || Number.isNaN(Date.parse(at))) return <span />;
  const day = dayWords(at, now);
  const time = clock.format(Date.parse(at));
  return (
    <WholeName name={`${day}, ${time}`}>
      <time dateTime={at} className="text-muted-foreground">
        {day === "Today" ? time : day}
      </time>
    </WholeName>
  );
}

/** "Who changed the drawing": what happened to it, the newest first. */
export function PlanHistory({ work }: { readonly work: WorkView }) {
  const { proposals, problem } = use(OpenProposalContext)?.decided ?? {
    proposals: [],
    problem: null,
  };
  return (
    <PlanPart name="history" title="Who changed the drawing">
      {problem === null ? null : <ProposalsNotRead problem={problem} />}
      <ol className="text-[0.8125rem] leading-4.75">
        {planEvents(work, proposals).map(({ at, what, more, details }) => (
          <li
            key={`${at} ${what}`}
            className="grid grid-cols-[4.25rem_minmax(0,1fr)] gap-x-2.5 py-1.5"
          >
            <When at={at} />
            <div className="flex flex-col gap-0.5 wrap-anywhere">
              <p className="font-semibold">{what}</p>
              {more.map((line) => (
                <p key={line} className="text-soft">
                  {line}
                </p>
              ))}
              {details === undefined ? null : (
                <div className="text-muted-foreground">
                  <WhatItDid {...details} />
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
    </PlanPart>
  );
}
