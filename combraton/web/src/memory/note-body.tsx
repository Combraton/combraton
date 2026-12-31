import { showSentence, showSigns } from "@combraton/drawing";
import type { MemoryRow, WorkRow } from "@combraton/drawing/views";
import { TriangleAlertIcon } from "lucide-react";

import { useHost } from "../host.ts";
import { AgentMark, Button } from "../parts/index.ts";
import { shownLines } from "../receipt/shown.ts";
import { momentOf } from "../step/times.ts";
import { type Place, placeName, usesByPlace, usesLine, writerInSentence } from "./memory-words.ts";
import { YouSaid } from "./you-said.tsx";

const day = new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric" });

// `null` where the time cannot be read. Then the page says nothing of it.
function dayOf(at: string): string | null {
  const moment = momentOf(at);
  return moment === null ? null : day.format(moment);
}

/** The place where something happened, as a link when the person can go there. */
function PlaceLink({
  place,
  runId = null,
  rows,
}: {
  readonly place: Place;
  readonly runId?: string | null;
  readonly rows: readonly WorkRow[];
}) {
  const { openChat, openWork } = useHost();
  const said = placeName(place, rows);
  const name = said === null ? null : showSentence(said);
  const { workId, stepId, chatId } = place;
  if (name === null) return null;
  const open = rows.some((row) => row.workId === workId)
    ? () => openWork(workId ?? "", { runId, stepId })
    : chatId === null
      ? null
      : () => openChat(chatId);
  if (open === null) return name;
  return (
    <button
      type="button"
      onClick={open}
      className="cursor-pointer rounded-sm text-start underline decoration-foreground/24 underline-offset-2 outline-none hover:decoration-current focus-visible:ring-2 focus-visible:ring-ring"
    >
      {name}
    </button>
  );
}

function Uses({ memory, rows }: { readonly memory: MemoryRow; readonly rows: readonly WorkRow[] }) {
  if (memory.uses.length === 0) return <p>{usesLine(memory.uses)}.</p>;
  return (
    <details>
      <summary className="cursor-pointer rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
        {usesLine(memory.uses)}
      </summary>
      <ul className="mt-2 flex flex-col gap-1.5 border-s ps-3">
        {usesByPlace(memory.uses).map(({ key, use, says }) => (
          <li key={key} className="flex flex-wrap gap-x-1">
            <span>{says}</span>
            {placeName(use, rows) === null ? null : (
              <span>
                in <PlaceLink place={use} rows={rows} />
              </span>
            )}
            {dayOf(use.at) === null ? null : <span>on {dayOf(use.at)}</span>}
          </li>
        ))}
      </ul>
    </details>
  );
}

const Files = ({ files }: { readonly files: readonly string[] }) => (
  <span className="font-mono text-xs wrap-anywhere">{files.map(showSigns).join(", ")}</span>
);

function Outdated({
  files,
  doing,
  onStillTrue,
}: {
  readonly files: readonly string[];
  readonly doing: boolean;
  readonly onStillTrue: () => void;
}) {
  return (
    <div className="my-1 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[0.8125rem]">
      <p className="flex min-w-0 gap-1.5 text-warning-foreground">
        <TriangleAlertIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
        <span>
          May be out of date. {files.length === 1 ? "This file" : "These files"} changed or went
          away since: <Files files={files} />
        </span>
      </p>
      <Button size="small" disabled={doing} onClick={onStillTrue}>
        Still true
      </Button>
    </div>
  );
}

// Who wrote the note and who used it, and below that where it is from, when, and its files.
function Facts({
  memory,
  rows,
}: {
  readonly memory: MemoryRow;
  readonly rows: readonly WorkRow[];
}) {
  const { by, files, source } = memory;
  const hasPlace = placeName(source, rows) !== null;
  const savedOn = dayOf(memory.savedAt);
  return (
    <div className="mt-0.5 flex flex-col gap-0.5 text-[0.8125rem] text-muted-foreground">
      <div className="flex flex-wrap items-start gap-x-1.5 text-soft">
        <p className="flex items-center gap-1">
          {by === "person" ? null : <AgentMark agent={by} named />}
          <span>Written by {writerInSentence(by)}</span>
        </p>
        <span aria-hidden>·</span>
        <Uses memory={memory} rows={rows} />
      </div>
      <p>
        {hasPlace ? (
          <>
            From <PlaceLink place={source} runId={source.runId} rows={rows} />
            {savedOn === null ? null : " · "}
          </>
        ) : null}
        {savedOn}
        {files.length === 0 ? null : (
          <>
            {hasPlace || savedOn !== null ? " · " : null}
            About <Files files={files} />
          </>
        )}
      </p>
    </div>
  );
}

/** The text of a note, and below it whether it may be out of date, who used it and where it is from. */
export function NoteBody({
  memory,
  rows,
  isNew,
  doing,
  onStillTrue,
}: {
  readonly memory: MemoryRow;
  readonly rows: readonly WorkRow[];
  readonly isNew: boolean;
  /** Something is being sent, so nothing else can be. */
  readonly doing: boolean;
  /** The person says that a note that may be out of date still holds. */
  readonly onStillTrue: () => void;
}) {
  return (
    <div className="flex w-full min-w-0 flex-col gap-0.5 @2xl/page:col-start-2 @2xl/page:row-start-1">
      <p className="max-w-[70ch] text-[0.9375rem] leading-6 break-words whitespace-pre-wrap">
        {shownLines(memory.text)}
        {isNew ? (
          <span className="ms-2 rounded-full border border-primary/45 px-1.75 py-px text-xs font-bold text-primary">
            new
          </span>
        ) : null}
      </p>
      {memory.quote === undefined ? null : (
        <YouSaid quote={memory.quote} className="max-w-[70ch] text-[0.8125rem] text-soft" />
      )}
      {memory.maybeOutdated ? (
        <Outdated files={memory.changedFiles} {...{ doing, onStillTrue }} />
      ) : null}
      <Facts memory={memory} rows={rows} />
    </div>
  );
}
