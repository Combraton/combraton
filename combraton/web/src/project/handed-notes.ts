// "Gave it a finding": what a piece of work was given from the memory of earlier work, in words.
import { oneLine } from "@combraton/drawing";
import type { NoteFromWork } from "@combraton/drawing/views";

import { counted } from "../receipt/words.ts";
import type { ProjectCard } from "./project-cards.ts";

/** What one earlier piece of work gave to a later one. */
export interface HandedNote {
  /** The id of the earlier work. */
  readonly from: string;
  /** What that is called, for people who do not see the line that leads from it. */
  readonly title: string;
  readonly words: string;
}

const gaveIt: Readonly<Record<NoteFromWork["kind"], string>> = {
  finding: "Gave it a finding",
  decision: "Gave it a decision",
  rejected: "Gave it a rejected idea",
};

const said = ({ kind, isPersons, text }: NoteFromWork) =>
  `${isPersons ? "Gave it your words" : gaveIt[kind]}: “${oneLine(text)}”`;

// More lines than these cross each other, and nobody follows them.
const mostLines = 2;

/** What the work with these notes was given, by those of the `earlier` cards that are on the page. */
export function handedNotes(
  given: readonly NoteFromWork[],
  earlier: readonly Pick<ProjectCard, "id" | "title">[],
): readonly HandedNote[] {
  const handed = earlier.flatMap(({ id, title }) => {
    const notes = given.filter(({ workId }) => workId === id);
    const told = notes.find(({ kind }) => kind === "finding") ?? notes[0];
    if (told === undefined) return [];
    const more = notes.length - 1;
    const rest = more === 0 ? "" : `, and ${counted(more, "more note")}`;
    return [{ from: id, title, words: `${said(told)}${rest}` }];
  });
  return handed.slice(0, mostLines);
}
