import type { MemoryRow, WorkRow } from "@combraton/drawing/views";
import { PlusIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { useCalls } from "../calls.ts";
import { Button, EmptyPlace, ProblemNote } from "../parts/index.ts";
import { PageColumn, PageTop } from "../parts/page.tsx";
import { SearchField } from "../parts/search-field.tsx";
import { useDoing } from "../telegram/use-doing.ts";
import { useAllWork } from "../use-all-work.ts";
import { useAnswer } from "../use-answer.ts";
import { MemoryNote } from "./memory-note.tsx";
import { type Filter, filters, found, saveToMemory } from "./memory-words.ts";
import { SaveNote } from "./save-note.tsx";

const names: readonly Filter[] = [
  "all",
  "decision",
  "finding",
  "rejected",
  "unconfirmed",
  "outdated",
];

/** Which notes to show. A group with nothing in it is left out, unless it is the chosen one. */
function Filters({
  memories,
  chosen,
  onChoose,
}: {
  readonly memories: readonly MemoryRow[];
  readonly chosen: Filter;
  readonly onChoose: (filter: Filter) => void;
}) {
  return (
    <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5">
      {names.map((name) => {
        const count = memories.filter(filters[name].has).length;
        if (count === 0 && name !== "all" && name !== chosen) return null;
        return (
          <button
            key={name}
            type="button"
            aria-pressed={name === chosen}
            onClick={() => onChoose(name)}
            className="flex h-7 cursor-pointer items-center gap-1.75 rounded-lg border border-input bg-card px-2.25 text-[0.8125rem] font-semibold whitespace-nowrap outline-none hover:border-line-loud focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-primary/45 aria-pressed:bg-primary/10"
          >
            {filters[name].label}
            <span className="font-medium text-muted-foreground tabular-nums">{count}</span>
          </button>
        );
      })}
    </div>
  );
}

/** The notes of a project, and a new request for them when something was done. */
function useMemories(projectId: string) {
  const { listMemory } = useCalls();
  const { state: rows } = useAllWork();
  const [changes, setChanges] = useState(0);
  // A step that ends can bring new notes.
  const ended = rows
    .filter((row) => row.projectId === projectId)
    .reduce((sum, { stepsDone }) => sum + stepsDone, 0);
  const ask = useCallback(() => listMemory({ projectId }), [listMemory, projectId]);
  const answered = useAnswer(ask, `${changes} ${ended}`);
  return { ...answered, rows, again: () => setChanges((count) => count + 1) };
}

/** Turns memory on or off for the agents of this project. Off is said in a sentence, never hidden. */
function Switch({
  projectId,
  isOn,
  onChanged,
}: {
  readonly projectId: string;
  readonly isOn: boolean;
  readonly onChanged: () => void;
}) {
  const { turnMemory } = useCalls();
  const { doing, problem, run } = useDoing();
  return (
    <>
      <p
        className={`flex flex-wrap items-center gap-x-1 gap-y-2 text-[0.8125rem] ${isOn ? "-my-2.5 text-muted-foreground" : "justify-between rounded-xl border bg-card px-4 py-3 text-card-foreground"}`}
      >
        <span>
          {isOn
            ? "Agents of this project use its memory."
            : "Memory is off for this project. Agents are given no notes and write none."}
        </span>
        <Button
          look={isOn ? "quiet" : "normal"}
          size="small"
          disabled={doing}
          onClick={() => run(() => turnMemory({ projectId, on: !isOn }), onChanged)}
        >
          {isOn ? "Turn off for agents" : "Turn on"}
        </Button>
      </p>
      {problem ? <ProblemNote problem={problem} /> : null}
    </>
  );
}

/**
 * Gives the keyboard to a note once the new list is here, because the button that was pressed can be
 * gone by then. `box` takes it when that note is not shown.
 */
function useNextNote(memories: readonly MemoryRow[]) {
  const box = useRef<HTMLDivElement>(null);
  const next = useRef<string | null>(null);
  useEffect(() => {
    if (next.current === null) return;
    const isKept = memories.some(({ memoryId }) => memoryId === next.current);
    const note = isKept
      ? box.current?.querySelector<HTMLElement>(`[data-note="${next.current}"]`)
      : null;
    next.current = null;
    (note ?? box.current)?.focus({ preventScroll: true });
  }, [memories]);
  return { box, next };
}

const NothingKept = () => (
  <EmptyPlace>
    Nothing is kept yet. Agents write notes when they finish a step, and you can save any answer in
    a chat with “{saveToMemory}”.
  </EmptyPlace>
);

// The groups of notes at the left, and a field that looks for words in them at the right.
function Looking({
  matching,
  search,
  filter,
  onSearch,
  onFilter,
}: {
  readonly matching: readonly MemoryRow[];
  readonly search: string;
  readonly filter: Filter;
  readonly onSearch: (search: string) => void;
  readonly onFilter: (filter: Filter) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
      <Filters memories={matching} chosen={filter} onChoose={onFilter} />
      <div className="flex max-w-full flex-[1_1_17rem] @4xl/page:flex-[0_1_17rem]">
        <SearchField label="Search by words, file or agent" value={search} onChange={onSearch} />
      </div>
    </div>
  );
}

// The notes with their search and filter. Before the first note there is nothing to look through.
function Notes({
  projectId,
  memories,
  rows,
  added,
  onChanged,
}: {
  readonly projectId: string;
  readonly memories: readonly MemoryRow[];
  readonly rows: readonly WorkRow[];
  /** The notes that the person wrote since the page was opened. */
  readonly added: readonly string[];
  readonly onChanged: () => void;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const { box, next } = useNextNote(memories);
  if (memories.length === 0) return <NothingKept />;
  const matching = found(memories, search);
  const shown = matching.filter(filters[filter].has);
  return (
    <div ref={box} tabIndex={-1} className="flex flex-col gap-3.5 outline-none">
      <Looking {...{ matching, search, filter }} onSearch={setSearch} onFilter={setFilter} />
      {shown.length === 0 ? (
        <EmptyPlace>No note fits. Try other words, or show all.</EmptyPlace>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {shown.map((memory, place) => (
            <MemoryNote
              key={memory.memoryId}
              memory={memory}
              projectId={projectId}
              rows={rows}
              isNew={added.includes(memory.memoryId)}
              neighbour={(shown[place + 1] ?? shown[place - 1])?.memoryId ?? ""}
              onChanged={(memoryId) => {
                next.current = memoryId;
                onChanged();
              }}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

/** What a project's agents remember, and where each memory was used. */
export function MemoryPage({ projectId }: { readonly projectId: string }) {
  const { value, problem, rows, again } = useMemories(projectId);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState<readonly string[]>([]);
  if (value === null && problem === null) return <EmptyPlace>Loading the memory…</EmptyPlace>;
  return (
    <PageColumn>
      <PageTop
        title="What this project knows"
        sentence="Agents are given the notes that fit their work, whichever agent wrote them."
      >
        <Button look="main" onClick={() => setAdding(true)}>
          <PlusIcon aria-hidden />
          Add a note
        </Button>
      </PageTop>
      {problem ? (
        <ProblemNote problem={problem}>
          <Button size="small" onClick={again}>
            Try again
          </Button>
        </ProblemNote>
      ) : null}
      {value ? (
        <>
          <Switch projectId={projectId} isOn={value.isOn} onChanged={again} />
          <Notes {...{ projectId, rows, added }} memories={value.memories} onChanged={again} />
        </>
      ) : null}
      {adding ? (
        <SaveNote
          projectId={projectId}
          onClose={() => setAdding(false)}
          onSaved={(memoryId) => {
            setAdding(false);
            // The same words again are the note that is there already.
            const isThere = value?.memories.some((one) => one.memoryId === memoryId);
            if (!isThere) setAdded([...added, memoryId]);
            again();
          }}
        />
      ) : null}
    </PageColumn>
  );
}
