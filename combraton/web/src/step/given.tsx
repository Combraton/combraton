// The tab "Given": what a step was given, part by part, and what the person wants otherwise.
import { showSentence, type Step } from "@combraton/drawing";
import type { RunView, StepDetails, StepView, WorkView } from "@combraton/drawing/views";
import { GitBranchIcon } from "lucide-react";
import {
  type ComponentProps,
  type ReactNode,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { ChangesDialog } from "../compare/changes-dialog.tsx";
import { ProjectContext, type WorkPlace } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { useAllWork } from "../use-all-work.ts";
import { savedAsTyped } from "../work/keeps-words.ts";
import { type Given as Card, GivenCard } from "./given-card.tsx";
import { givenCards, sortDrafts } from "./given-cards.tsx";
import { changesFrom, type Draft, runToBranch, useKeptChanges } from "./kept-changes.ts";
import { GoneParts, LateParts } from "./unsent-parts.tsx";

interface GivenProps {
  readonly work: WorkView;
  readonly run: RunView;
  readonly view: StepView;
  readonly step: Step;
  readonly details: StepDetails;
  readonly isLatest: boolean;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}

const quiet = "text-[0.8125rem] text-muted-foreground";

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2 pt-1">
      <h3 id={id} className="text-[0.8125rem] font-bold">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Cards({
  cards,
  none = null,
  onChange,
}: {
  readonly cards: readonly Card[];
  readonly none?: string | null;
  readonly onChange: ((draft: Draft) => void) | null;
}) {
  if (cards.length === 0) return none === null ? null : <p className={quiet}>{none}</p>;
  return (
    <ul className="flex flex-col gap-2">
      {cards.map((card, at) => (
        <GivenCard key={`${card.draft.part} ${card.draft.id ?? at}`} {...{ card, onChange }} />
      ))}
    </ul>
  );
}

// What was sent, letter by letter, with what the app tells every agent.
function WholeMessage({ brief, isAll }: { readonly brief: string; readonly isAll: boolean }) {
  return (
    <details open={isAll} className="text-sm">
      <summary className="cursor-pointer rounded-sm text-[0.8125rem] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
        The whole message, word for word
      </summary>
      <p className="mt-2 leading-5 whitespace-pre-wrap wrap-anywhere">{brief}</p>
    </details>
  );
}

// What the step itself left behind for later agents, and where memory did not look.
function Around({ notes, notSearched }: StepDetails) {
  return (
    <>
      {notes.length === 0 ? null : (
        <Section title="What it wrote down">
          <ul className="flex list-disc flex-col gap-1 ps-4 text-sm">
            {notes.map((note) => (
              <li key={note.memoryId}>{showSentence(note.text)}</li>
            ))}
          </ul>
        </Section>
      )}
      {notSearched.length === 0 ? null : (
        <Section title="Not looked through">
          <p className="text-sm">{showSentence(notSearched.join(" "))}</p>
        </Section>
      )}
    </>
  );
}

// All cards under their headings. An older run has only its message and the notes from memory.
function Parts({
  cards: { brief, handOffs, said, sentBack, memory },
  step,
  hasParts,
  onChange,
}: {
  readonly cards: ReturnType<typeof givenCards>;
  readonly step: Step;
  readonly hasParts: boolean;
  readonly onChange: ((draft: Draft) => void) | null;
}) {
  const noHandOff = step.after.length === 0 ? "None. This step started the work." : "None.";
  return (
    <>
      {hasParts ? (
        <>
          <Section title="The brief">
            <Cards cards={brief} onChange={onChange} />
          </Section>
          <Section title="Hand-offs">
            <Cards cards={handOffs} none={noHandOff} onChange={onChange} />
          </Section>
        </>
      ) : null}
      {sentBack.length === 0 ? null : (
        <Section title="Why it was sent back">
          <Cards cards={sentBack} onChange={null} />
          {onChange === null ? null : (
            <p className={quiet}>A new path does this step from its beginning, without this.</p>
          )}
        </Section>
      )}
      {said.length === 0 ? null : (
        <Section title="What you said">
          <Cards cards={said} onChange={null} />
        </Section>
      )}
      <Section title="From project memory">
        <Cards cards={memory} none="Nothing from memory." onChange={onChange} />
      </Section>
    </>
  );
}

const isAtWork = ({ state }: StepView) => state === "working" || state === "needsYou";

// Only the first path can be left for another one, so what is kept is always kept for that.
function useKeptFor({ workId, runs }: WorkView, { id: stepId, name }: Step) {
  const runId = runs[0]?.runId ?? "";
  return useKeptChanges({ workId, runId, stepId, name: showSentence(name) });
}

// The button that opened the question can be gone when it closes. Then the keyboard goes to the tab.
function useKeyboardAfter(isAsking: boolean) {
  const top = useRef<HTMLDivElement>(null);
  const wasAsking = useRef(false);
  useLayoutEffect(() => {
    if (wasAsking.current && !isAsking && document.activeElement === document.body) {
      top.current?.focus();
    }
    wasAsking.current = isAsking;
  }, [isAsking]);
  return top;
}

/** What the step was given in one round. The latest one can be changed for a new path. */
export function Given({ work, run, view, step, details, isLatest, onPlace }: GivenProps) {
  const { state: rows } = useAllWork();
  const kept = useKeptFor(work, step);
  const [isAsking, setAsking] = useState(false);
  const top = useKeyboardAfter(isAsking);
  const { brief, parts = [], round } = details;
  const canBranch = runToBranch(work)?.runId === run.runId;
  const canChange = isLatest && parts.length > 0 && !view.reused && canBranch;
  if (brief === null) return <p className={quiet}>It has not been told anything yet.</p>;
  const { given, gone } = sortDrafts(details, kept.drafts);
  const cards = givenCards(details, run.workflow, rows, canChange ? given : []);
  const when = !isLatest ? `, in round ${round}` : round > 1 ? ", in its latest round" : "";
  // The card goes with its button, so the keyboard goes to the top of the tab.
  const takeBack = (draft: Draft) => {
    top.current?.focus();
    kept.change(draft);
  };
  return (
    <div {...savedAsTyped} ref={top} tabIndex={-1} className="flex flex-col gap-3 outline-none">
      {kept.isLate ? (
        <LateParts kept={kept} workflow={run.workflow} isBegun={work.runs.length > 1} />
      ) : null}
      <p className={quiet}>
        Exactly what this agent received{when}.
        {canChange ? " Changes apply on the new path that you branch from here." : ""}
      </p>
      <Parts
        {...{ cards, step }}
        hasParts={parts.length > 0}
        onChange={canChange ? kept.change : null}
      />
      {canChange ? (
        <>
          <GoneParts drafts={gone} workflow={run.workflow} onChange={takeBack} />
          <Branch isOff={isAtWork(view)} onAsk={() => setAsking(true)} />
        </>
      ) : null}
      <Around {...details} />
      <WholeMessage brief={brief} isAll={parts.length === 0} />
      {isAsking ? (
        <Asks
          {...{ work, run, step, kept, onPlace }}
          isClosed={!canBranch}
          changes={changesFrom(given)}
          onClose={() => setAsking(false)}
        />
      ) : null}
    </div>
  );
}

function Asks({
  work: { projectId, runs },
  ...props
}: Pick<GivenProps, "work"> & Omit<ComponentProps<typeof ChangesDialog>, "isBegun">) {
  return (
    <ProjectContext value={projectId}>
      <ChangesDialog {...props} isBegun={runs.length > 1} />
    </ProjectContext>
  );
}

function Branch({ isOff, onAsk }: { readonly isOff: boolean; readonly onAsk: () => void }) {
  return (
    <div className="flex flex-col items-start gap-1.5">
      <Button className="max-w-full whitespace-normal" disabled={isOff} onClick={onAsk}>
        <GitBranchIcon aria-hidden />
        Branch from here with these changes
      </Button>
      {isOff ? (
        <p className={quiet}>This step is still at work. Wait for its end, or stop it first.</p>
      ) : null}
    </div>
  );
}
