// A note that was typed and not saved, kept until it is saved or the person presses Cancel.
import type { NoteKind } from "@combraton/drawing/views";
import { useState } from "react";

import { useHost } from "../host.ts";
import { KeptUnsaved } from "../parts/kept-unsaved.ts";

/** What the person writes down: a kind, a text and the files that it is about. */
export interface WrittenNote {
  readonly kind: NoteKind;
  readonly text: string;
  readonly files: readonly string[];
}

/** What stands in the fields. The files are still one text, with a line for each. */
export interface TypedNote {
  readonly kind: NoteKind;
  readonly text: string;
  readonly files: string;
}

const drafts = new KeptUnsaved<TypedNote>();

// An empty field, or one with the text that it began with, holds nothing that could be lost.
const isTyped = (now: string, before: string) => now.trim() !== "" && now !== before;

/** The fields of one note, which `key` names, and what becomes of them. */
export function useKeptNote(projectId: string, key: string, note: WrittenNote) {
  const project = useHost().projectName(projectId);
  const place = `Your note for the memory${project ? ` of ${project}` : ""}`;
  const first = { ...note, files: note.files.join("\n") };
  const [typed, setTyped] = useState<TypedNote>(() => drafts.get(key) ?? first);
  const change = (part: Partial<TypedNote>) => {
    const next = { ...typed, ...part };
    setTyped(next);
    if (isTyped(next.text, first.text) || isTyped(next.files, first.files)) {
      drafts.set(key, next, place);
    } else drafts.delete(key);
  };
  const save = async <Answer>(send: () => Promise<Answer>): Promise<Answer> => {
    const sent = drafts.get(key);
    const answer = await drafts.save(key, place, send);
    // What was typed meanwhile is not saved yet, so it stays.
    if (drafts.get(key) === sent) drafts.delete(key);
    return answer;
  };
  return { typed, change, save, drop: () => void drafts.delete(key) };
}
