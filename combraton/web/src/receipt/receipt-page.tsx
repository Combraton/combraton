import { asSentence } from "@combraton/drawing";
import type { Receipt, RunView } from "@combraton/drawing/views";
import { type ReactNode, useCallback } from "react";

import { useCalls } from "../calls.ts";
import { ProblemNote } from "../parts/problem-note.tsx";
import { StateWord } from "../parts/state-word.tsx";
import { useAnswer } from "../use-answer.ts";
import type { WorkScreenProps } from "../work/work-screen-props.ts";

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <h2 className="text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

const listLook = "flex flex-col gap-1.5 text-sm";

function Parts({ receipt }: { readonly receipt: Receipt }) {
  return (
    <>
      <Section title="Asked">
        <p className="text-sm">{receipt.asked}</p>
      </Section>
      <Section title="Done">
        <ul className={listLook}>
          {receipt.done.map((step) => (
            <li key={step.name}>
              <span className="font-medium">{asSentence(step.name)}</span> {step.line}
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Proved">
        {receipt.proved.length === 0 ? (
          <p className="text-sm">Nothing. No command passed.</p>
        ) : (
          <ul className={listLook}>
            {receipt.proved.map((proof) => (
              <li key={proof.name} className="flex flex-col gap-0.5">
                <span className="flex items-center gap-2">
                  <StateWord word="Passed" tone="proved" />
                  <span className="font-medium">{proof.name}</span>
                </span>
                <code className="font-mono text-xs">{proof.command}</code>
                <span className="text-muted-foreground">{proof.line}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title="Not proved">
        <ul className={listLook}>
          {receipt.notProved.map((item) => (
            <li key={item}>{item}</li>
          ))}
          {receipt.notProved.length === 0 ? <li>Nothing is listed.</li> : null}
        </ul>
      </Section>
    </>
  );
}

/** The short account at the end of a run: asked, done, proved and not proved. */
export function ReceiptPage({ run }: WorkScreenProps & { readonly run: RunView }) {
  const { receipt } = useCalls();
  const { runId } = run;
  const ask = useCallback(() => receipt({ runId }), [receipt, runId]);
  const { value, problem } = useAnswer(ask);
  return (
    <div className="scrollbar-gutter-both min-h-0 flex-1 overflow-auto">
      <div className="mx-auto flex max-w-2xl flex-col gap-5 p-5">
        <h2 className="text-lg font-semibold">{run.now}</h2>
        {problem ? <ProblemNote problem={problem} /> : null}
        {value === null ? null : <Parts receipt={value} />}
      </div>
    </div>
  );
}
