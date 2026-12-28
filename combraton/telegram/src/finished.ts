// The message at the end of a run.
import { commandLimit, noFileChanged, withoutLocalPaths } from "@combraton/drawing";
import type { Receipt, RunView, WorkView } from "@combraton/drawing/views";

import { clip, cut, type Shown, write } from "./message.ts";
import { heading } from "./wanted.ts";

const mostLines = 6;

function part(title: string, lines: readonly string[], empty: string): string {
  if (lines.length === 0) return `${title}\n${empty}`;
  const shown = lines.slice(0, mostLines).map((line) => `- ${clip(withoutLocalPaths(line), 170)}`);
  const more = lines.length - shown.length;
  return [title, ...shown, ...(more > 0 ? [`- And ${more} more, in Combraton.`] : [])].join("\n");
}

/** The short receipt of a run that has reached its end. Without a receipt it says so. */
export function finishedMessage(work: WorkView, run: RunView, receipt: Receipt | null): Shown {
  const title = heading(work, run);
  if (receipt === null) {
    return write([
      title,
      `\n${clip(withoutLocalPaths(run.now), 500)}\n\nOpen Combraton to read the receipt.`,
    ]);
  }
  const limit = receipt.proved.length > 0 ? [commandLimit] : [];
  const unproved = [...receipt.notProved, ...limit];
  const parts = [
    part(
      "Done",
      receipt.done.map(({ name, line }) => (line === "" ? name : `${name}: ${line}`)),
      "Nothing.",
    ),
    part(
      "Proved",
      receipt.proved.map(({ name, line }) => `${name}: ${line}`),
      "Nothing. No command checked the result.",
    ),
    part("Not proved", unproved, "No command checked this work."),
  ];
  // After one path went into the person's folder, the other one never can.
  const isWaiting = receipt.files.length > 0 && work.runs.every((one) => one.mergedAt === null);
  const where =
    receipt.files.length === 0 ? noFileChanged : isWaiting ? "Not in your folder yet." : "";
  const first = `The work is finished. ${where}`.trimEnd();
  return write([title, `\n${first}\n\n${cut(parts.join("\n\n"), 3600)}`]);
}
