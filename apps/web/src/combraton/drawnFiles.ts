// The files of a change as the app draws them, and which of them the person sees.
import { showSigns } from "@combraton/drawing";
import type { LineCommentsProps } from "@combraton/web";
import type { FileDiffMetadata } from "@pierre/diffs";
import { useMessages } from "gt-react";
import { useRef, useState } from "react";

import type { AnnotatableCodeViewHandle } from "../components/diffs/AnnotatableCodeView";
import {
  buildFileDiffIdentityKey,
  fnv1a32,
  getRenderablePatch,
  resolveFileDiffPath,
} from "../lib/diffRendering";

/**
 * The file with its name as a person may see it, so that no hidden sign turns it round. It is only to be
 * drawn: a comment needs the name that the file has.
 */
export function withShownName(file: FileDiffMetadata): FileDiffMetadata {
  const { prevName } = file;
  return {
    ...file,
    name: showSigns(file.name),
    ...(prevName === undefined ? {} : { prevName: showSigns(prevName) }),
  };
}

/** A file, with its lines where it has any. */
export type DrawnFile = ReturnType<typeof useDrawn>[number];

/** Each file as the app draws it, with its lines where it has any. */
export function useDrawn(files: LineCommentsProps["files"]) {
  const messages = useMessages();
  return files.map(({ path, how, patch }) => {
    const diffs =
      patch === null ? null : getRenderablePatch(patch, "combraton-patch", undefined, messages);
    const lines =
      patch === null || diffs?.kind !== "files"
        ? []
        : diffs.files.map((fileDiff) => ({
            fileDiff,
            filePath: resolveFileDiffPath(fileDiff),
            fileKey: buildFileDiffIdentityKey(fileDiff),
            fileVersion: fnv1a32(patch),
          }));
    return { path, how, patch, isRaw: diffs?.kind === "raw", lines };
  });
}

/** Which file is in sight, and the way to one. */
export function useInSight(fileKeys: readonly string[]) {
  const viewer = useRef<AnnotatableCodeViewHandle | null>(null);
  const [inSight, setInSight] = useState<string | null>(null);
  const gone = useRef<string | null>(null);
  const isSeen = (id: string) => {
    const view = viewer.current?.getInstance();
    const top = view?.getTopForItem(id);
    if (!view || top === undefined) return false;
    return top >= view.getScrollTop() - 1 && top < view.getScrollTop() + view.getHeight();
  };
  const onScroll = () => {
    const view = viewer.current?.getInstance();
    if (!view) return;
    // The last files can be too short to come to the top. The one that was asked for is meant then.
    if (gone.current !== null && isSeen(gone.current)) return setInSight(gone.current);
    gone.current = null;
    const above = (id: string) => (view.getTopForItem(id) ?? Infinity) <= view.getScrollTop() + 1;
    setInSight(fileKeys.findLast(above) ?? null);
  };
  const go = (id: string) => {
    gone.current = id;
    setInSight(id);
    viewer.current?.scrollTo({ type: "item", id, align: "start" });
  };
  const known = inSight !== null && fileKeys.includes(inSight) ? inSight : (fileKeys[0] ?? null);
  return { viewer, inSight: known, onScroll, go };
}
