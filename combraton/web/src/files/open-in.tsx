// The buttons that open a file or a folder in a program of the person's computer, by their click only.
import { keysHidden } from "@combraton/drawing";
import type { CallError, OpenWhere } from "@combraton/drawing/views";
import { ExternalLinkIcon, FolderIcon } from "lucide-react";
import { useState } from "react";

import type { Editors } from "../editors.ts";
import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { useLost } from "../parts/lost.ts";
import { ProblemNote } from "../parts/problem-note.tsx";
import { asCallError } from "../problems.ts";
import { EditorMenu } from "./editor-menu.tsx";

/** The program that shows folders. It points at a file, and knows no lines. */
const FOLDERS = "file-manager";

const chosenOf = ({ ready, chosen }: Editors) => ({
  name: ready.find(({ id }) => id === chosen)?.name ?? "the editor",
  showsFolders: chosen === FOLDERS,
});

// Opens something, once at a time, and keeps why it did not open until the next try.
function useOpening() {
  const [state, setState] = useState<{
    readonly isBusy: boolean;
    readonly problem: CallError | null;
  }>({ isBusy: false, problem: null });
  const isLost = useLost() !== null;
  const start = (open: () => Promise<void>) => {
    if (state.isBusy) return;
    setState({ isBusy: true, problem: null });
    open().then(
      () => setState({ isBusy: false, problem: null }),
      (error: unknown) => setState({ isBusy: false, problem: asCallError(error) }),
    );
  };
  return { ...state, isLost, start };
}

/** Opens the folder of a run or of a project, with the choice of the program beside it. */
export function OpenFolder({
  where,
  note,
}: {
  /** Whose folder it is. The server knows where that lies. */
  readonly where: OpenWhere;
  /** What it means to change something there. */
  readonly note: string;
}) {
  const { editors, noEditors } = useHost();
  const { isBusy, isLost, problem, start } = useOpening();
  const program = editors && chosenOf(editors);
  return (
    <>
      <div className="ms-auto flex max-w-full">
        {editors && program ? (
          <button
            type="button"
            disabled={isLost}
            aria-busy={isBusy}
            onClick={() => start(() => editors.openFolder({ where }))}
            className="flex min-h-7.5 min-w-0 cursor-pointer items-center gap-1.75 rounded-s-(--control-radius) border border-input bg-popover px-2.5 text-[0.8125rem] font-semibold shadow-xs/5 outline-none hover:bg-accent/50 focus-visible:z-1 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-64 dark:bg-input/32 dark:hover:bg-input/64"
          >
            <FolderIcon aria-hidden className="size-3.75 shrink-0" />
            <span className="wrap-anywhere">
              {program.showsFolders ? "Show" : "Open"} the folder in {program.name}
            </span>
          </button>
        ) : null}
        <EditorMenu {...{ editors, noEditors, note }} />
      </div>
      {problem ? (
        <div className="basis-full">
          <ProblemNote problem={problem} />
        </div>
      ) : null}
    </>
  );
}

/** Opens one file, at its first changed line where there is one. Nothing without a program. */
export function OpenFile({
  where,
  path,
  name,
  line,
  isShort = false,
}: {
  readonly where: OpenWhere;
  /** As the server gave it. */
  readonly path: string;
  readonly name: string;
  readonly line: number | null;
  /** One word in a row of files. A screen reader still hears the program and the file. */
  readonly isShort?: boolean;
}) {
  const { editors } = useHost();
  const { isBusy, isLost, problem, start } = useOpening();
  if (!editors) return null;
  const program = chosenOf(editors);
  const words = program.showsFolders
    ? `Show in ${program.name}`
    : line === null
      ? `Open in ${program.name}`
      : `Open at line ${line}`;
  const inside = line === null || program.showsFolders ? "" : ` in ${program.name}`;
  return (
    <>
      <Button
        size="small"
        className="min-h-6.5! max-w-full whitespace-normal!"
        disabled={isLost}
        aria-busy={isBusy}
        aria-label={`${words}${inside}: ${keysHidden(name)}`}
        onClick={() => start(() => editors.open({ where, path, line }))}
      >
        {isShort ? null : <ExternalLinkIcon aria-hidden className="size-3.5!" />}
        {isShort ? (program.showsFolders ? "Show" : "Open") : words}
      </Button>
      {problem ? (
        <div className="basis-full">
          <ProblemNote problem={problem} />
        </div>
      ) : null}
    </>
  );
}
