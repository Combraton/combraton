// What a decided proposal did, as the chat and the Plan show it.
import type { CallError } from "@combraton/drawing/views";

import { ProblemNote } from "../parts/problem-note.tsx";

/** Says that the list of the decided proposals was not read, and why. */
export const ProposalsNotRead = ({ problem }: { readonly problem: CallError }) => (
  <div className="flex flex-col gap-1.5 text-sm">
    <p>What became of the changes proposed here was not read.</p>
    <ProblemNote problem={problem} />
  </div>
);

/** The sentences of a proposal, under a heading that opens them. */
export const WhatItDid = ({
  title,
  lines,
}: {
  readonly title: string;
  readonly lines: readonly string[];
}) => (
  <details className="basis-full">
    <summary className="cursor-pointer">{title}</summary>
    <ul className="mt-1 flex list-disc flex-col gap-1 ps-4.5">
      {lines.map((line) => (
        <li key={line} className="wrap-anywhere">
          {line}
        </li>
      ))}
    </ul>
  </details>
);
