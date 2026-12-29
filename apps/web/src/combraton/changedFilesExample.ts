// A run at work whose changed files a test decides, as the server would tell them.
import type { RunFile } from "@combraton/drawing/views";
import {
  changedFile,
  filesOf,
  linesOf,
  queuePatch,
} from "@combraton/web/examples/changed-files.ts";

import { liveExample } from "./liveExample";

/** Begins with these files. `tell` says that there are others now, and `asked` counts the questions. */
export function following(first: readonly RunFile[]) {
  let files = first;
  let patch = queuePatch;
  const asked = { files: 0, lines: 0 };
  const example = liveExample("files", () => ({
    runFiles: ({ runId }) => {
      asked.files += 1;
      return Promise.resolve(filesOf(runId, files));
    },
    runFileLines: ({ runId, path }) => {
      asked.lines += 1;
      const file = files.find((one) => one.path === path);
      const none = { how: null, noLines: "notChanged" } as const;
      return Promise.resolve(
        linesOf(runId, file ?? changedFile(path), file ? { patch, firstLine: 17 } : none),
      );
    },
  }));
  let news = 0;
  const tell = (next: readonly RunFile[], nextPatch = patch) => {
    [files, patch] = [next, nextPatch];
    news += 1;
    const now = news;
    example.change((run) => ({ ...run, filesNews: now }));
  };
  return { ...example, asked, tell };
}
