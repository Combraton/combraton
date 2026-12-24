// The one sentence on top of the comparison. It says "passed" only of what is proved.
import type { Comparison } from "@combraton/drawing/views";

import { capital, counted, thePath } from "../receipt/words.ts";
import { type CheckRow, checkRows, fileGroups, type Paths } from "./facts.ts";

const unfinishedWords = {
  running: "is still working",
  needsYou: "waits for you",
  paused: "is paused",
  done: null,
  ended: null,
};

// What one check says about both paths. A path that did not run it is not said to have failed it.
function kindOf({ cells }: CheckRow) {
  const [first = "notRun", second = "notRun"] = cells.map((cell) => cell?.result);
  if (first === "passed") {
    if (second === "passed") return "both";
    return { notRun: "ranFirst", stale: "provesFirst", notPassed: "onlyFirst" }[second];
  }
  if (second === "passed") {
    return { notRun: "ranSecond", stale: "provesSecond", notPassed: "onlySecond" }[first];
  }
  return "neither";
}

const listed = (names: readonly string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

function proofWords(paths: Paths): readonly string[] {
  const rows = checkRows(paths);
  if (rows.length === 0) return ["neither path has a check"];
  const of = (kind: ReturnType<typeof kindOf>) => rows.filter((row) => kindOf(row) === kind);
  const what = (some: readonly CheckRow[]) => {
    if (some.length === rows.length && some.length > 1) return "every check";
    if (some.length > 3) return counted(some.length, "check");
    return listed(some.map(({ name }) => `"${name}"`));
  };
  const say = (kind: ReturnType<typeof kindOf>, words: (names: string, one: boolean) => string) => {
    const some = of(kind);
    if (some.length === 0) return [];
    const names = what(some);
    // "Every check" is one in grammar, however many there are.
    return [words(names, some.length === 1 || names === "every check")];
  };
  const isStale = rows.some(({ cells }) => cells.some((cell) => cell?.result === "stale"));
  if (of("neither").length === rows.length) {
    return [isStale ? "no command proves either path" : "no command passed on either path"];
  }
  const proves = (one: boolean) => (one ? "proves" : "prove");
  return [
    ...say("both", (names) => `both paths passed ${names}`),
    ...say("onlyFirst", (names) => `only the first path passed ${names}`),
    ...say("onlySecond", (names) => `only the second path passed ${names}`),
    ...say("provesFirst", (names, one) => `${names} ${proves(one)} the first path, not the second`),
    ...say(
      "provesSecond",
      (names, one) => `${names} ${proves(one)} the second path, not the first`,
    ),
    ...say("ranFirst", (names) => `${names} ran only on the first path`),
    ...say("ranSecond", (names) => `${names} ran only on the second path`),
    ...say("neither", (names, one) => `${names} ${proves(one)} neither path`),
  ];
}

function changeWords(files: Comparison["files"]): string {
  const { different, onlyFirst, onlySecond, unknown } = fileGroups(files);
  const apart = different.length + onlyFirst.length + onlySecond.length;
  if (files.length === 0) return "neither changed a file";
  const differ = `their changes differ in ${apart} of ${counted(files.length, "file")}`;
  if (unknown.length === 0) return apart > 0 ? differ : "their changes are the same";
  if (apart > 0) return `${differ}, and ${unknown.length} cannot be compared`;
  return `${counted(unknown.length, "changed file")} cannot be compared`;
}

/** That the paths are not both done, as the runs stand now. `null` when both are. */
export function unfinishedSentence(paths: Paths): string | null {
  const unfinished = paths.flatMap(({ run }) => {
    const words = unfinishedWords[run.state];
    return words === null ? [] : [`${thePath[run.path]} ${words}`];
  });
  if (unfinished.length === 0) return null;
  return `${capital(unfinished.join(" and "))}, so this is not yet the whole comparison.`;
}

/** What each path proved and how far apart their changes are, or that they are not both done. */
export function sentence(paths: Paths, files: Comparison["files"]): string {
  const unfinished = unfinishedSentence(paths);
  if (unfinished !== null) return unfinished;
  const proofs = proofWords(paths);
  const proved = capital(proofs.join("; "));
  const changes = changeWords(files);
  return proofs.length > 1 ? `${proved}. ${capital(changes)}.` : `${proved}, and ${changes}.`;
}
