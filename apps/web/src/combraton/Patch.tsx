import type { FileDiffMetadata } from "@pierre/diffs";
import { FileDiff } from "@pierre/diffs/react";
import { useMessages } from "gt-react";

import { DiffWorkerPoolProvider } from "../components/DiffWorkerPoolProvider";
import { useRenderedAppearance } from "../hooks/useTheme";
import {
  DIFF_SURFACE_THEME_UNSAFE_CSS,
  getRenderablePatch,
  resolveFileDiffPath,
  useDiffThemeName,
} from "../lib/diffRendering";
import { PREFERRED_HIGHLIGHTER } from "../lib/syntaxHighlighting";
import { withShownName } from "./drawnFiles";

function DrawnFiles({ files }: { readonly files: readonly FileDiffMetadata[] }) {
  const themeType = useRenderedAppearance();
  const theme = useDiffThemeName(themeType);
  return (
    <DiffWorkerPoolProvider>
      {files.map((file) => (
        <FileDiff
          key={resolveFileDiffPath(file)}
          fileDiff={file}
          options={{
            collapsed: false,
            diffStyle: "unified",
            disableFileHeader: false,
            theme,
            themeType,
            preferredHighlighter: PREFERRED_HIGHLIGHTER,
            unsafeCSS: DIFF_SURFACE_THEME_UNSAFE_CSS,
          }}
        />
      ))}
    </DiffWorkerPoolProvider>
  );
}

/** The difference of one or more files, drawn as the app draws it in its own diffs. */
export default function Patch({ patch }: { readonly patch: string }) {
  const drawn = getRenderablePatch(patch, "combraton-patch", undefined, useMessages());
  if (drawn?.kind === "raw") {
    return <pre className="overflow-x-auto rounded-md bg-muted/40 p-2 text-xs">{drawn.text}</pre>;
  }
  return <DrawnFiles files={(drawn?.files ?? []).map(withShownName)} />;
}
