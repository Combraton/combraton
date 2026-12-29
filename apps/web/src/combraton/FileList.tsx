// oxlint-disable combraton/no-untranslated-copy -- words on screen are plain English, as on our screens
// The files of a change, above it: how much changed in each, and which one is in sight.
import { showSigns } from "@combraton/drawing";
import { type LineCommentsProps, LinesChanged } from "@combraton/web";
import { endsWords, placesOf } from "@combraton/web/patch-rows";
import type { FileDiffMetadata } from "@pierre/diffs";

import type { DrawnFile } from "./drawnFiles";

const count = (file: FileDiffMetadata) => ({
  added: file.hunks.reduce((sum, { additionLines }) => sum + additionLines, 0),
  removed: file.hunks.reduce((sum, { deletionLines }) => sum + deletionLines, 0),
});

const rowLook =
  "flex min-h-7 min-w-0 flex-1 items-center gap-3 rounded-md px-2 py-1 text-start text-xs";

function FileLine({
  file: { path, patch, lines },
  inSight,
  onGo,
}: {
  readonly file: DrawnFile;
  readonly inSight: string | null;
  readonly onGo: (fileKey: string) => void;
}) {
  const [first] = lines;
  const name = <span className="min-w-0 flex-1 font-mono wrap-anywhere">{showSigns(path)}</span>;
  if (first === undefined) {
    return (
      <div className={rowLook}>
        {name}
        {patch === null ? (
          <span className="shrink-0 text-muted-foreground">Its lines cannot be shown.</span>
        ) : null}
      </div>
    );
  }
  const isHere = first.fileKey === inSight;
  return (
    <button
      type="button"
      aria-current={isHere ? "true" : undefined}
      onClick={() => onGo(first.fileKey)}
      className={`${rowLook} cursor-pointer outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset ${isHere ? "bg-accent" : ""}`}
    >
      {name}
      <span className="shrink-0">
        <LinesChanged {...count(first.fileDiff)} />
      </span>
    </button>
  );
}

// The app's own drawing of a change does not tell how a line ends.
function Ends({ patch }: Pick<DrawnFile, "patch">) {
  const words = patch === null ? "" : endsWords(placesOf(patch));
  return words === "" ? null : (
    <p className="basis-full px-2 pb-1 text-xs text-muted-foreground">{words}</p>
  );
}

/** Each changed file on a line. A click goes to it. From six on the list scrolls. */
export function FileList({
  files,
  inSight,
  onGo,
  renderOpen,
}: {
  readonly files: readonly DrawnFile[];
  readonly inSight: string | null;
  readonly onGo: (fileKey: string) => void;
  readonly renderOpen: LineCommentsProps["renderOpen"];
}) {
  // One file has its name over its lines already, so it stands here only for its button.
  if (files.length < (renderOpen ? 1 : 2)) return null;
  return (
    <ul
      aria-label="Changed files"
      className="flex max-h-35 shrink-0 flex-col overflow-y-auto scrollbar-gutter-stable"
    >
      {files.map((file) => (
        <li key={file.path} className="flex flex-wrap items-center gap-x-2">
          <FileLine {...{ file, inSight, onGo }} />
          {renderOpen?.(file)}
          <Ends patch={file.patch} />
        </li>
      ))}
    </ul>
  );
}
