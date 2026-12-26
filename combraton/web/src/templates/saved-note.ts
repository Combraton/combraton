import { useEffect, useState } from "react";

const notes = new Map<string, string>();

/** Keeps a sentence about a template that was just saved, for the list that opens next. */
export const noteSaved = (projectId: string, words: string) => void notes.set(projectId, words);

/** What was saved last, until the list is left. The list can say something newer. */
export function useSavedNote(projectId: string) {
  const [note, setNote] = useState(() => notes.get(projectId) ?? null);
  useEffect(() => () => void notes.delete(projectId), [projectId]);
  return [note, setNote] as const;
}
