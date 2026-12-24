import type { MemoryRow, WorkRow } from "@combraton/drawing/views";
import { SearchIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { useCalls } from "../calls.ts";
import { Button, EmptyPlace, ProblemNote } from "../parts/index.ts";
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
            className="flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border border-input px-2.5 text-sm whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-foreground/48 aria-pressed:bg-secondary aria-pressed:text-foreground"
          >
            {filters[name].label}
            <span className="tabular-nums">{count}</span>
          </button>
        );
      })}
    </div>
  );
}

function Search({
  value,
  onChange,
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
}) {
  return (
    <label className="relative">
      <span className="sr-only">Search the memory</span>
      <SearchIcon
        aria-hidden
        className="pointer-events-none absolute start-2.5 top-2 size-4 text-muted-foreground"
      />
      <input
        type="search"
        value={value}
        placeholder="Search by words, file or agent"
        onChange={(event) => onChange(event.target.value)}
        className="h-8 w-full rounded-lg border border-input bg-popover ps-8.5 pe-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
    </label>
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
      <p className="flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2 text-sm">
        <span className="flex-1 basis-60">
          {isOn
            ? "Agents of this project use its memory."
            : "Memory is off for this project. Agents are given no notes and write none."}
        </span>
        <Button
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

// The notes with their search and filter. Before the first note there is nothing to look through.
function Notes({
  projectId,
  memories,
  rows,
  onChanged,
}: {
  readonly projectId: string;
  readonly memories: readonly MemoryRow[];
  readonly rows: readonly WorkRow[];
  readonly onChanged: () => void;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const { box, next } = useNextNote(memories);
  const matching = found(memories, search);
  const shown = matching.filter(filters[filter].has);
  return (
    <div ref={box} tabIndex={-1} className="flex flex-col gap-5 outline-none">
      {memories.length === 0 ? null : (
        <>
          <Search value={search} onChange={setSearch} />
          <Filters memories={matching} chosen={filter} onChoose={setFilter} />
        </>
      )}
      {memories.length === 0 ? (
        <NothingKept />
      ) : shown.length === 0 ? (
        <EmptyPlace>No note fits. Try other words, or show all.</EmptyPlace>
      ) : (
        <ul className="flex flex-col divide-y">
          {shown.map((memory, place) => (
            <MemoryNote
              key={memory.memoryId}
              memory={memory}
              projectId={projectId}
              rows={rows}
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
  if (value === null && problem === null) return <EmptyPlace>Loading the memory…</EmptyPlace>;
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 p-6 max-md:p-4">
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex flex-1 basis-60 flex-col gap-1">
          <h2 className="text-xl font-semibold">What this project knows</h2>
          <p className="text-sm text-muted-foreground">
            Agents are given the notes that fit their work, whichever agent wrote them.
          </p>
        </div>
        <Button onClick={() => setAdding(true)}>Add a note</Button>
      </div>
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
          <Notes projectId={projectId} memories={value.memories} rows={rows} onChanged={again} />
        </>
      ) : null}
      {adding ? (
        <SaveNote
          projectId={projectId}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            again();
          }}
        />
      ) : null}
    </div>
  );
}
