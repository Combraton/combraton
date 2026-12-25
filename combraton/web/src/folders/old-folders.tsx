// The folders that old runs left on the disk. The person ticks which ones go; none goes by itself.
import type { CallError, OldFolders as Work } from "@combraton/drawing/views";
import { useState } from "react";

import { Button, ProblemNote } from "../parts/index.ts";
import { counted } from "../receipt/words.ts";
import { RemoveDialog } from "./remove-dialog.tsx";
import { type Removed, useOldFolders } from "./use-old-folders.ts";
import { bytesOf, countIn, factsOf, folderWords, isTickedAtFirst, sizeWords } from "./words.ts";

function Row({
  work,
  ticked,
  problem,
  onTick,
}: {
  readonly work: Work;
  readonly ticked: boolean;
  readonly problem: CallError | undefined;
  readonly onTick: (ticked: boolean) => void;
}) {
  return (
    <li className="flex flex-col gap-2 border-t py-3 first:border-t-0">
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          className="mt-1 accent-primary"
          checked={ticked}
          onChange={(event) => onTick(event.target.checked)}
        />
        <span className="min-w-0 flex-1">
          <span className="block font-medium break-words">{work.title}</span>
          <span className="block text-muted-foreground">{factsOf(work)}</span>
          <span className="block">{folderWords(work)}</span>
        </span>
      </label>
      {problem ? <ProblemNote problem={problem} /> : null}
    </li>
  );
}

function RemoveBar({
  chosen,
  onRemove,
}: {
  readonly chosen: readonly Work[];
  readonly onRemove: () => void;
}) {
  const count = countIn(chosen);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button look="danger" disabled={count === 0} onClick={onRemove}>
        {count === 0 ? "Remove folders" : `Remove ${counted(count, "folder")}`}
      </Button>
      <p className="text-muted-foreground">
        {count === 0 ? "Tick what you are done with." : `Together ${sizeWords(bytesOf(chosen))}.`}
      </p>
    </div>
  );
}

const nothingRemoved: Removed = { runIds: new Set(), failures: new Map() };

const resultWords = ({ runIds, failures }: Removed): string => {
  const removed = runIds.size === 0 ? "" : `Removed ${counted(runIds.size, "folder")}.`;
  if (failures.size === 0) return removed;
  return `${removed} Not all of them could go. The list says why.`.trim();
};

// What was just removed is gone from the list at once, not only when all is measured again.
const without = (works: readonly Work[], { runIds }: Removed) =>
  works
    .map((work) => ({ ...work, folders: work.folders.filter((one) => !runIds.has(one.runId)) }))
    .filter(({ folders }) => folders.length > 0);

/** The list for works that were read already, with the button that asks before it removes. */
export function OldFoldersList({
  works: found,
  onRemoved,
}: {
  readonly works: readonly Work[];
  readonly onRemoved: () => void;
}) {
  const [ticks, setTicks] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [asking, setAsking] = useState(false);
  const [removed, setRemoved] = useState(nothingRemoved);
  const works = without(found, removed);
  const words = resultWords(removed);
  const isTicked = (work: Work) => ticks.get(work.workId) ?? isTickedAtFirst(work);
  const chosen = works.filter(isTicked);
  const finish = (now: Removed) => {
    setRemoved(now);
    // What the person ticked was for the list that they saw.
    setTicks(new Map());
    setAsking(false);
    onRemoved();
  };
  return (
    <>
      <p role="status" className={words === "" ? "sr-only" : "font-medium"}>
        {words}
      </p>
      {works.length === 0 ? (
        <p>No old run has a folder left.</p>
      ) : (
        <>
          <ul>
            {works.map((work) => (
              <Row
                key={work.workId}
                work={work}
                ticked={isTicked(work)}
                problem={removed.failures.get(work.workId)}
                onTick={(ticked) => setTicks((now) => new Map(now).set(work.workId, ticked))}
              />
            ))}
          </ul>
          <RemoveBar chosen={chosen} onRemove={() => setAsking(true)} />
        </>
      )}
      {asking ? (
        <RemoveDialog works={chosen} onRemoved={finish} onClose={() => setAsking(false)} />
      ) : null}
    </>
  );
}

function Found() {
  const { works, problem, again } = useOldFolders();
  return (
    <>
      {problem ? (
        <ProblemNote problem={problem}>
          <Button size="small" onClick={again}>
            Try again
          </Button>
        </ProblemNote>
      ) : null}
      {works !== null ? (
        <OldFoldersList works={works} onRemoved={again} />
      ) : problem ? null : (
        <p role="status" className="text-muted-foreground">
          Measuring the folders. This can take a minute.
        </p>
      )}
    </>
  );
}

/** The heading of this part. `server` is its name when there is more than one. */
export const oldFoldersTitle = (server: string | null): string =>
  server === null ? "Folders of old runs" : `Folders of old runs on ${server}`;

/** The part of the storage settings for the folders of old runs. It measures them when it is asked. */
export function OldFolders() {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-3 text-sm text-foreground">
      <p className="text-muted-foreground">
        Each run works in a folder of its own, which stays when the run is over. Remove the folders
        of work that you are done with. Nothing is removed by itself.
      </p>
      {open ? (
        <Found />
      ) : (
        <Button className="self-start" onClick={() => setOpen(true)}>
          Show old folders
        </Button>
      )}
    </div>
  );
}
