// What the person has to know of the last run before another one starts: what the new run gets from it,
// and what it does not. What nobody could tell is said too.
import { keysHidden } from "@combraton/drawing";
import type { ChangesNow, PathInList, RunAgain } from "@combraton/drawing/views";

import { capital, counted, thePath } from "../receipt/words.ts";

/** One thing to know before a new run, in bold words and what follows from them. */
export interface Note {
  readonly title: string;
  readonly text?: string;
  /** Files outside of the project, each with its path. */
  readonly files?: readonly string[];
}

// What counts first where a run has two paths.
const order: readonly ChangesNow[] = ["inYourFolder", "notInYourFolder", "unknown", "removed"];

function changesNote(
  name: string,
  pathName: (path: PathInList) => string,
  paths: readonly PathInList[],
): readonly Note[] {
  const most = order.find((one) => paths.some(({ changes }) => changes === one));
  const path = paths.find(({ changes }) => changes === most);
  if (path === undefined) return [];
  if (most === "inYourFolder") {
    return [
      {
        title: `${capital(pathName(path))} is in your folder.`,
        text: "The new run begins with its changes.",
      },
    ];
  }
  if (most === "notInYourFolder") {
    return [
      {
        title: `${capital(name)} is not in your folder yet.`,
        text: `The new run does not know its changes. You can still merge ${name} later.`,
      },
    ];
  }
  if (most === "removed") {
    return [
      {
        title: `You removed the folder of ${pathName(path)}.`,
        text: "Its changes were not merged, and the new run does not know them.",
      },
    ];
  }
  // Its receipt was never made, or its merge was cut off. This is true of both.
  return [
    {
      title: `Nobody can tell now whether ${pathName(path)} has changes that are not in your folder.`,
      text: "The new run knows only what is in your folder.",
    },
  ];
}

function outsideNote(name: string, outside: RunAgain["outside"]): readonly Note[] {
  if (outside === null) {
    return [{ title: `Nobody can tell now whether ${name} left files outside your project.` }];
  }
  if (outside.length === 0) return [];
  return [
    {
      title: `${capital(name)} left ${counted(outside.length, "file")} outside your project.`,
      text:
        outside.length === 1
          ? "It is still there, so the new run can find it or write over it."
          : "They are still there, so the new run can find them or write over them.",
      files: outside.map(({ path }) => path),
    },
  ];
}

/** Everything to know of the last run, the most important first. */
export function lastRunNotes({ last, outside, drawingChanged = [] }: RunAgain) {
  const { paths } = last;
  const name = `run ${last.number}`;
  const pathName = ({ path }: PathInList) =>
    paths.length > 1 ? `${thePath[path]} of ${name}` : name;
  const changed = drawingChanged.flatMap(({ runId, what }): readonly Note[] => {
    const path = paths.find((one) => one.runId === runId);
    if (path === undefined) return [];
    return [
      { title: `The drawing is not the same as in ${pathName(path)}.`, text: keysHidden(what) },
    ];
  });
  return [...changesNote(name, pathName, paths), ...changed, ...outsideNote(name, outside)];
}
