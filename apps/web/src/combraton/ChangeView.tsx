// oxlint-disable combraton/no-untranslated-copy -- words on screen are plain English, as on our screens
// The lines of a change, on which the person comments with the mouse or with the keyboard.
import type { FileDiffMetadata } from "@pierre/diffs";
import { type KeyboardEvent, type RefObject, useId, useRef, useState } from "react";

import {
  AnnotatableCodeView,
  type AnnotatableCodeViewHandle,
} from "../components/diffs/AnnotatableCodeView";
import { useRenderedAppearance } from "../hooks/useTheme";
import { resolveFileDiffPath, useDiffThemeName } from "../lib/diffRendering";
import { PREFERRED_HIGHLIGHTER } from "../lib/syntaxHighlighting";
import { firstLine, inWords, moved, type MoveKey } from "./changeLines";
import { lineAt, type PointedLine, rangeBetween } from "./changePointer";
import { withShownName } from "./drawnFiles";
import type { ShownFile, useLineCommenting } from "./useLineCommenting";

type Commenting = ReturnType<typeof useLineCommenting>;
type Viewer = RefObject<AnnotatableCodeViewHandle | null>;

const nothing = () => null;
const moves: readonly string[] = ["ArrowUp", "ArrowDown", "Home", "End"];
const isMove = (key: string): key is MoveKey => moves.includes(key);

// Upstream fixes these at the size of usual letters.
const growingLetters = `
[data-diffs-header] {
  height: 2rem !important;
  min-height: 2rem !important;
  font-size: 0.75rem !important;
}
[data-diffs-header] :is([data-title], [data-prev-name]) { line-height: 1rem !important; }
[data-diffs-header] :is([data-additions-count], [data-deletions-count]) {
  font-size: 0.75rem !important;
}
:is([data-separator="line-info"], [data-separator="line-info-basic"]) { height: 1.5rem !important; }
:is([data-separator="line-info"], [data-separator="line-info-basic"]) [data-separator-content] {
  font-size: 0.75rem !important;
}`;

function useLook() {
  const themeType = useRenderedAppearance();
  return {
    theme: useDiffThemeName(themeType),
    themeType,
    preferredHighlighter: PREFERRED_HIGHLIGHTER,
    diffStyle: "unified",
    lineDiffType: "none",
    lineHoverHighlight: "both",
    stickyHeaders: true,
    // A long line takes more rows, so that nobody has to scroll sideways to read it.
    overflow: "wrap",
  } as const;
}

/** What the keys do to the marked line, and what a screen reader hears of it. */
function useKeys(
  files: readonly ShownFile[],
  { marked, setMarked, commenting }: Commenting,
  viewer: Viewer,
  inSight: string | null,
) {
  const [heard, setHeard] = useState("");
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const { key, target } = event;
    if (event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent.isComposing) return;
    if (!(target instanceof Element) || target.closest("[data-diff-comment-annotation], button"))
      return;
    if (!isMove(key) && key !== "Enter") return;
    event.preventDefault();
    if (key === "Enter" && marked !== null) return commenting.begin(marked.id, marked.range);
    // The first key only shows where the person is.
    const next =
      marked === null || !isMove(key)
        ? firstLine(files, inSight)
        : moved(files, marked, key, event.shiftKey);
    if (next === null) return;
    setMarked(next);
    setHeard(inWords(files, next));
    const { end: lineNumber, endSide: side = "additions" } = next.range;
    viewer.current?.scrollTo({ type: "line", id: next.id, lineNumber, side, align: "nearest" });
  };
  const onFocus = () => setHeard(marked === null ? "" : inWords(files, marked));
  return { heard, onKeyDown, onFocus };
}

/** A drag over lines, or a click on one, begins a comment on them. */
function usePointer(viewer: Viewer, { commenting }: Commenting) {
  const from = useRef<PointedLine | null>(null);
  return {
    onPointerDown: ({ nativeEvent }: { readonly nativeEvent: PointerEvent }) => {
      from.current = nativeEvent.button === 0 ? lineAt(nativeEvent) : null;
    },
    onPointerUp: ({ nativeEvent }: { readonly nativeEvent: PointerEvent }) => {
      const to = lineAt(nativeEvent);
      const range = to && rangeBetween(from.current, to);
      from.current = null;
      const shown = viewer.current?.getInstance()?.getRenderedItems() ?? [];
      const item = shown.find(({ element }) => element === to?.box);
      if (range && item) commenting.begin(item.id, range);
    },
  };
}

/** The place of the keys. It is beside the lines and not around them, so that those are read too. */
function Keys({
  place,
  heard,
  onFocus,
}: {
  readonly place: RefObject<HTMLDivElement | null>;
  readonly heard: string;
  readonly onFocus: () => void;
}) {
  const id = useId();
  return (
    <>
      <div
        ref={place}
        tabIndex={0}
        role="application"
        aria-label="The lines of the change"
        aria-describedby={id}
        onFocus={onFocus}
        className="pointer-events-none absolute inset-0 z-10 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      />
      <p id={id} className="sr-only">
        Up and Down go from line to line, with Shift over several. Home and End go to the ends of
        the file. Enter begins a comment.
      </p>
      <p aria-live="polite" className="sr-only">
        {heard}
      </p>
    </>
  );
}

// The heading of a file, beside the name that upstream draws.
const headingWith = (howOf: (path: string) => string) =>
  function Heading(file: FileDiffMetadata) {
    const path = resolveFileDiffPath(file);
    return (
      <h3 className="ms-2 shrink-0 text-xs font-normal text-muted-foreground">
        <span className="sr-only">{path}, </span>
        {howOf(path)}
      </h3>
    );
  };

type ViewProps = Pick<
  Parameters<typeof AnnotatableCodeView>[0],
  "environmentId" | "codeViewKey" | "sectionId" | "sectionTitle" | "composerDraftTarget"
> & {
  readonly files: readonly ShownFile[];
  readonly commenting: Commenting;
  readonly viewer: Viewer;
  readonly keys: RefObject<HTMLDivElement | null>;
  /** The file that is at the top. */
  readonly inSight: string | null;
  readonly onScroll: () => void;
  /** Whether a file was added, changed or removed, by its name as it is shown. */
  readonly howOf: (shownPath: string) => string;
};

/** The change itself. */
export function ChangeView({
  files,
  commenting: all,
  viewer,
  keys,
  inSight,
  onScroll,
  howOf,
  ...props
}: ViewProps) {
  const { heard, onKeyDown, onFocus } = useKeys(files, all, viewer, inSight);
  return (
    <div
      className="relative flex min-h-80 flex-1 flex-col"
      onKeyDown={onKeyDown}
      {...usePointer(viewer, all)}
    >
      <AnnotatableCodeView
        {...props}
        className="min-h-0 flex-1 overflow-auto rounded-lg border [--diffs-font-size:0.8125rem] [--diffs-line-height:1.25rem]"
        viewerRef={viewer}
        files={files.map((file) => ({
          ...file,
          fileDiff: withShownName(file.fileDiff),
          collapsed: false,
        }))}
        pendingFiles={[]}
        commenting={all.commenting}
        options={useLook()}
        unsafeCSSExtra={growingLetters}
        onScroll={onScroll}
        renderHeaderFilenameSuffix={headingWith(howOf)}
        renderHeaderPrefix={nothing}
        onFileCollapsedChange={nothing}
      />
      <Keys place={keys} heard={heard} onFocus={onFocus} />
    </div>
  );
}
