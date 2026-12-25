// The page of one project: what ended, what it gave to later work, and what waits or goes on now.
import { PlusIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { useCalls } from "../calls.ts";
import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { PageColumn, PageTop } from "../parts/page.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useNow } from "../parts/use-now.ts";
import { notHereYet, useAllWork } from "../use-all-work.ts";
import { useAnswer } from "../use-answer.ts";
import { useComesToFront } from "../use-comes-to-front.ts";
import { HandedLines, HandedWords } from "./handed-lines.tsx";
import { type HandedNote, handedNotes } from "./handed-notes.ts";
import { EarlierCard, NowCard } from "./project-card.tsx";
import { type ProjectCard, type ProjectChat, projectCards } from "./project-cards.ts";

/** How many cards of earlier work stand there before the person asks for all. */
const firstShown = 6;

const minute = 60_000;

/**
 * The rows of the project, and its drawings and results. Those are asked for again when a row changed,
 * and when the person comes back: no row says that somebody changed a file of a run.
 */
function useWork(projectId: string) {
  const { projectWork } = useCalls();
  const { state: all, problem: noNews, again } = useAllWork();
  const rows = all.filter((row) => row.projectId === projectId && !row.archived);
  const [asked, setAsked] = useState(0);
  const cameBack = useComesToFront();
  const news = rows.map(({ workId, state, updatedAt }) => `${workId} ${state} ${updatedAt}`);
  const ask = useCallback(() => projectWork({ projectId }), [projectWork, projectId]);
  const { value, problem } = useAnswer(ask, `${asked} ${cameBack} ${news.join()}`);
  return {
    rows,
    isHere: all !== notHereYet,
    works: value?.works ?? null,
    problem: noNews ?? problem,
    again: () => {
      again();
      setAsked((count) => count + 1);
    },
  };
}

const heading = "text-[0.8125rem] font-semibold text-muted-foreground";

function Earlier({
  cards,
  all,
  onAll,
}: {
  readonly cards: readonly ProjectCard[];
  readonly all: number;
  readonly onAll: () => void;
}) {
  const now = useNow(true, minute);
  const list = useRef<HTMLUListElement>(null);
  const [isAsked, setAsked] = useState(false);
  // The button that was pressed is gone, so the keyboard goes to the first card that came.
  useEffect(() => {
    if (!isAsked) return;
    list.current?.children[firstShown]?.querySelector("button")?.focus();
  }, [isAsked]);
  if (cards.length === 0) return null;
  return (
    <section aria-labelledby="earlier" className="flex flex-col gap-2.5">
      <h3 id="earlier" className={heading}>
        Earlier
      </h3>
      <ul
        ref={list}
        className="grid grid-cols-1 gap-3.5 @lg/page:grid-cols-2 @3xl/page:grid-cols-3"
      >
        {cards.map((one) => (
          <EarlierCard key={one.key} one={one} now={now} />
        ))}
      </ul>
      {all > cards.length ? (
        <Button
          className="relative z-10 self-center"
          onClick={() => {
            onAll();
            setAsked(true);
          }}
        >
          Show all ({all})
        </Button>
      ) : null}
    </section>
  );
}

const NothingNow = () => (
  <div className="flex flex-col items-center gap-1 rounded-2xl border-[1.5px] border-dashed border-line-strong px-5 py-7 text-center text-sm">
    <b>Nothing is running</b>
    <p className="text-muted-foreground">Start a workflow to see it here.</p>
  </div>
);

function Now({
  cards,
  handed,
}: {
  readonly cards: readonly ProjectCard[];
  readonly handed: ReadonlyMap<string, readonly HandedNote[]>;
}) {
  return (
    <section aria-labelledby="now" className="flex flex-col gap-2.5">
      <h3 id="now" className={heading}>
        Now
      </h3>
      {cards.length === 0 ? <NothingNow /> : null}
      <ul className="flex flex-col gap-3.5 empty:hidden">
        {cards.map((one, index) => (
          <li key={one.key} className="flex flex-col gap-3.5">
            {/* Those of the first card stand above the heading, between the two parts of the page. */}
            {index === 0 ? null : (
              <HandedWords notes={handed.get(one.key) ?? []} to={one.key} title={one.title} />
            )}
            <NowCard one={one} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Cards({
  projectId,
  work: { rows, works },
  chats,
}: {
  readonly projectId: string;
  readonly work: ReturnType<typeof useWork>;
  readonly chats: readonly ProjectChat[];
}) {
  const root = useRef<HTMLDivElement>(null);
  const [showsAll, setShowsAll] = useState(false);
  const { now, earlier } = projectCards(projectId, rows, works, chats);
  const shown = showsAll ? earlier : earlier.slice(0, firstShown);
  const handed = new Map(now.map((one) => [one.key, handedNotes(one.given, shown)]));
  const [first] = now;
  const lines = [...handed].flatMap(([to, notes]) => notes.map(({ from }) => `${from} ${to}`));
  return (
    <div ref={root} className="relative flex flex-col gap-4.5">
      {lines.length === 0 ? null : (
        <HandedLines
          root={root}
          key={[...lines, ...shown.map(({ key }) => key), ...now.map(({ key }) => key)].join()}
        />
      )}
      <Earlier cards={shown} all={earlier.length} onAll={() => setShowsAll(true)} />
      {first ? (
        <HandedWords notes={handed.get(first.key) ?? []} to={first.key} title={first.title} />
      ) : null}
      <Now cards={now} handed={handed} />
    </div>
  );
}

/** The work of a project: earlier work as small cards, and what waits or goes on now as large ones. */
export function ProjectWorkPage({ projectId }: { readonly projectId: string }) {
  const { projectName, projectFolder, newWorkflow, ProjectChats } = useHost();
  const work = useWork(projectId);
  const { problem, isHere, again } = work;
  return (
    <PageColumn>
      <PageTop
        title={projectName(projectId) || "Project"}
        sentence={<span className="wrap-anywhere">{projectFolder(projectId)}</span>}
      >
        <Button look="main" onClick={() => newWorkflow(projectId)}>
          <PlusIcon aria-hidden />
          New workflow
        </Button>
      </PageTop>
      {problem ? (
        <ProblemNote problem={problem}>
          <Button size="small" onClick={again}>
            Try again
          </Button>
        </ProblemNote>
      ) : null}
      {isHere ? (
        <ProjectChats projectId={projectId}>
          {(chats) => <Cards {...{ projectId, work, chats }} />}
        </ProjectChats>
      ) : problem ? null : (
        <p role="status" className="text-sm text-muted-foreground">
          Loading the work…
        </p>
      )}
    </PageColumn>
  );
}
