// What a press on "Apply" would do, all of it: nothing that the person has to know is cut or left out.
import { type Answer, givesUp, listed } from "@combraton/drawing";
import type {
  CommandToRead,
  InstructionToRead,
  PressOfProposal,
  Proposal,
  ToNotice,
  WorkView,
} from "@combraton/drawing/views";
import { TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";

import { CommandBox } from "../parts/command-box.tsx";
import { ChangeSign, proposedSigns } from "./change-sign.tsx";
import { type Fact, factsOf, inAll, placeIds } from "./proposal-facts.ts";
import { type StepRow, stepRowsOf } from "./proposal-rows.ts";
import type { Way } from "./use-proposal.ts";

// In a narrow box the sign stands above its words, so that they have the whole width.
const beside =
  "grid gap-x-2.5 gap-y-1 px-3.5 @min-[26.25rem]/proposal:grid-cols-[4.875rem_minmax(0,1fr)]";
const small = "text-[0.8125rem] leading-4.5 text-muted-foreground";

// A sentence that has to be seen. The keyboard can be led to it.
const ToSee = ({ id, children }: { readonly id: string; readonly children: string }) => (
  <span data-proposed={id} className="wrap-anywhere">
    <span data-text tabIndex={-1} className="outline-none focus:ring-2 focus:ring-ring">
      {children}
    </span>
  </span>
);

const Quoted = ({ id, children }: { readonly id?: string; readonly children: string }) => (
  <blockquote
    data-proposed={id}
    className="border-s-2 ps-2.5 text-[0.8125rem] leading-4.5 wrap-anywhere whitespace-pre-wrap text-foreground"
  >
    <span data-text tabIndex={-1} className="outline-none focus:ring-2 focus:ring-ring">
      {children}
    </span>
  </blockquote>
);

const Before = ({ children }: { readonly children: ReactNode }) => (
  <div className="flex flex-col gap-1">
    <span className={small}>Before it was:</span>
    {children}
  </div>
);

const Command = ({ stepId, command, before }: CommandToRead) => (
  <>
    <span className={small}>This is the command to read. It runs on your computer:</span>
    <div data-proposed={placeIds.command(stepId)} className="flex flex-col">
      <CommandBox>{command}</CommandBox>
    </div>
    {before === null ? null : (
      <Before>
        <CommandBox>{before}</CommandBox>
      </Before>
    )}
  </>
);

const Instruction = ({
  stepId,
  what,
  text,
  before,
  by,
}: InstructionToRead & { readonly by: string | null }) => (
  <>
    <span className={small}>
      {what === "brief" ? "What it is told" : "What it has to hand on"}
      {by === null ? ", not in our words:" : `, as ${by} wrote it:`}
    </span>
    {text.trim() === "" ? (
      <span className={small}>Nothing.</span>
    ) : (
      <Quoted id={placeIds.instruction(stepId, what)}>{text}</Quoted>
    )}
    {before === null || before === "" ? null : (
      <Before>
        <Quoted>{before}</Quoted>
      </Before>
    )}
  </>
);

// Each answer, and which of them ends the work where another one lets it go on.
function answerWords(answers: readonly Answer[]): string {
  // Whole, where `quoted` would cut a long one.
  const wordsOf = (some: readonly Answer[]) => some.map(({ say }) => `“${say}”`);
  const all = `You can answer: ${wordsOf(answers).join(", ")}`;
  const ends = answers.filter((one) => givesUp(answers, one));
  if (ends.length === 0) return all;
  return `${all}. ${listed(wordsOf(ends))} ${ends.length === 1 ? "ends" : "end"} the work.`;
}

function Row({
  stepId,
  what,
  name,
  says,
  asks,
  children,
}: StepRow & { readonly children: ReactNode }) {
  return (
    <li
      data-row={stepId}
      tabIndex={-1}
      className={`${beside} scroll-mt-2 border-b py-2.5 outline-none focus:ring-2 focus:ring-ring focus:ring-inset`}
    >
      <span>
        <ChangeSign {...proposedSigns[what]} />
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        <h4 className="text-sm leading-5 font-semibold wrap-anywhere">{name}</h4>
        <p className={`${small} wrap-anywhere`}>{says}</p>
        {asks === null ? null : (
          <>
            <Quoted>{asks.question}</Quoted>
            <p className={`${small} wrap-anywhere`}>{answerWords(asks.answers)}</p>
          </>
        )}
        {children}
      </div>
    </li>
  );
}

const FactRow = ({ label, lines, idOf }: Fact) => (
  <div className={`${beside} text-[0.8125rem] leading-4.5`}>
    <dt className="text-muted-foreground">{label}</dt>
    <dd className="flex min-w-0 flex-col gap-1">
      {lines.map((line, at) =>
        idOf ? (
          <ToSee key={idOf(at)} id={idOf(at)}>
            {line}
          </ToSee>
        ) : (
          <span key={line} className="wrap-anywhere">
            {line}
          </span>
        ),
      )}
    </dd>
  </div>
);

// Where less is looked at from now on, that stands first and with a sign.
const isLessLookedAt = ({ about }: ToNotice) => about === "waits" || about === "loop";

/** What the person must not overlook. It stands before all the rest. */
export function Notices({ notice }: Pick<PressOfProposal, "notice">) {
  if (notice.length === 0) return null;
  const all = notice.map((one, at) => ({ ...one, id: placeIds.notice(at) }));
  const [less, chosen] = [all.filter(isLessLookedAt), all.filter((one) => !isLessLookedAt(one))];
  return (
    <section
      aria-label="Look at this first"
      className="flex flex-col gap-2 border-b bg-warning/8 px-3.5 py-2.5 text-[0.8125rem] leading-4.5"
    >
      {less.map(({ id, text }) => (
        <p key={id} className="flex gap-2 font-semibold">
          <TriangleAlertIcon
            aria-hidden
            className="mt-0.5 size-4 shrink-0 text-warning-foreground"
          />
          <ToSee id={id}>{text}</ToSee>
        </p>
      ))}
      {chosen.length === 0 ? null : (
        <div className="flex flex-col gap-1">
          <h4 className="font-semibold">Only you know whether you asked for this</h4>
          {chosen.map(({ id, text }) => (
            <p key={id}>
              <ToSee id={id}>{text}</ToSee>
            </p>
          ))}
        </div>
      )}
    </section>
  );
}

/** Why an agent wants it, in its own words, and what the person had asked for. */
export const WhyProposed = ({
  agent,
  why,
  asked,
}: Pick<Proposal, "why" | "asked"> & { readonly agent: string }) => (
  <div className="flex flex-col gap-1.5 border-b px-3.5 py-2.5">
    <span className={small}>{agent} writes:</span>
    <Quoted>{why}</Quoted>
    {asked === null ? null : (
      <details>
        <summary className={`cursor-pointer ${small}`}>What you had asked</summary>
        <Quoted>{asked}</Quoted>
      </details>
    )}
  </div>
);

/** What one press on "Apply" would do now: to each step, and in all. */
export function WhatItDoes({
  can,
  work,
  runId,
  by,
  way,
}: {
  readonly can: PressOfProposal;
  readonly work: WorkView;
  readonly runId: string | null;
  /** The agent that wrote what stands here in other words than ours. `null` where it may be anybody. */
  readonly by: string | null;
  readonly way: Way;
}) {
  const rows = stepRowsOf(can, work.values);
  const all = inAll(can);
  return (
    <>
      {rows.length === 0 ? null : (
        <ul aria-label="The steps that change">
          {rows.map((row) => (
            <Row key={`${row.what} ${row.stepId}`} {...row}>
              {can.commands.map((one) =>
                one.stepId === row.stepId ? <Command key="command" {...one} /> : null,
              )}
              {can.instructions.map((one) =>
                one.stepId === row.stepId ? <Instruction key={one.what} {...one} by={by} /> : null,
              )}
            </Row>
          ))}
        </ul>
      )}
      <dl className="flex flex-col gap-1.5 border-b py-2.5">
        {all.length === 0 ? null : <FactRow label="In all" lines={all} idOf={placeIds.change} />}
        {factsOf(can, work, { runId, way }).map((fact) => (
          <FactRow key={fact.label} {...fact} />
        ))}
      </dl>
    </>
  );
}
