// What a proposal would do, all of it: nothing that the person has to know is cut or left out.
import type {
  CommandToRead,
  InstructionToRead,
  PressOfProposal,
  Proposal,
} from "@combraton/drawing/views";
import type { ReactNode } from "react";

import { CommandBox } from "../parts/command-box.tsx";

function Part({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1">
      <h4 className="font-semibold">{title}</h4>
      {children}
    </section>
  );
}

const Lines = ({ lines }: { readonly lines: readonly string[] }) => (
  <ul className="flex list-disc flex-col gap-1 ps-4.5 wrap-anywhere">
    {lines.map((line) => (
      <li key={line}>{line}</li>
    ))}
  </ul>
);

const Before = ({ children }: { readonly children: ReactNode }) => (
  <div className="flex flex-col gap-1 text-muted-foreground">
    <span>Before it was:</span>
    {children}
  </div>
);

const Command = ({ stepId, name, command, before }: CommandToRead) => (
  <li className="flex flex-col gap-1">
    <span className="font-semibold wrap-anywhere">{name}</span>
    <div data-proposed={stepId} className="flex flex-col">
      <CommandBox>{command}</CommandBox>
    </div>
    {before === null ? null : (
      <Before>
        <CommandBox>{before}</CommandBox>
      </Before>
    )}
  </li>
);

const Quoted = ({ children }: { readonly children: string }) => (
  <p className="border-s-2 ps-2.5 wrap-anywhere whitespace-pre-wrap">{children}</p>
);

const Instruction = ({ name, what, text, before }: InstructionToRead) => (
  <li className="flex flex-col gap-1">
    <span className="wrap-anywhere">
      <b className="font-semibold">{name}</b> {what === "brief" ? "is told:" : "has to hand on:"}
    </span>
    <Quoted>{text}</Quoted>
    {before === null ? null : (
      <Before>
        <Quoted>{before}</Quoted>
      </Before>
    )}
  </li>
);

/** Why an agent wants it, in its own words, and what the person had asked for. */
export function WhyProposed({
  agent,
  why,
  asked,
}: Pick<Proposal, "why" | "asked"> & {
  readonly agent: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      {asked === null ? null : (
        <details>
          <summary className="cursor-pointer text-muted-foreground">You asked</summary>
          <Quoted>{asked}</Quoted>
        </details>
      )}
      <span className="text-muted-foreground">{agent} writes:</span>
      <Quoted>{why}</Quoted>
    </div>
  );
}

/** What one press on "Apply" would do now. What must not be overlooked stands first. */
export function WhatItDoes({ can }: { readonly can: PressOfProposal }) {
  const { notice, changes, commands, instructions, left, stillWrong } = can;
  const mustFix = stillWrong.filter(({ level }) => level === "mustFix");
  return (
    <>
      {notice.length === 0 ? null : (
        <div className="rounded-lg border border-warning/60 bg-warning/8 px-3 py-2">
          <Part title="Look at this first">
            <Lines lines={notice.map(({ text }) => text)} />
          </Part>
        </div>
      )}
      <Part title="What changes">
        <Lines lines={changes} />
      </Part>
      {commands.length === 0 ? null : (
        <Part title="Commands it would run on your computer">
          <ul className="flex flex-col gap-2.5">
            {commands.map((one) => (
              <Command key={one.stepId} {...one} />
            ))}
          </ul>
        </Part>
      )}
      {instructions.length === 0 ? null : (
        <Part title="What agents would be told. An agent wrote it.">
          <ul className="flex flex-col gap-2.5">
            {instructions.map((one) => (
              <Instruction key={`${one.stepId} ${one.what}`} {...one} />
            ))}
          </ul>
        </Part>
      )}
      {left.length === 0 ? null : (
        <Part title="What is left out">
          <Lines lines={left.map(({ why }) => why)} />
        </Part>
      )}
      {mustFix.length === 0 ? null : (
        <Part title="What still keeps it from running after that">
          <Lines lines={mustFix.map(({ text }) => text)} />
        </Part>
      )}
    </>
  );
}
