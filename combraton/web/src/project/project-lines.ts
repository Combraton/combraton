// The table of all projects: what each line says, and in which order they stand.
import { oneLine } from "@combraton/drawing";
import type { WorkRow } from "@combraton/drawing/views";

import { counted } from "../receipt/words.ts";
import { shownRows, waitsForPerson } from "../sidebar/rows.ts";
import type { ProjectChat } from "./project-cards.ts";

/** A project as the app knows it, with all its work, and its chats that no work holds. */
export interface OneProject {
  /** Its name among all computers. */
  readonly key: string;
  readonly name: string;
  readonly folder: string;
  /** The computer it is on. `null` when there is only one. */
  readonly computer: string | null;
  readonly connected: boolean;
  readonly rows: readonly WorkRow[];
  readonly chats: readonly ProjectChat[];
}

/** A line of the table. */
export interface ProjectLine extends Omit<OneProject, "rows" | "chats"> {
  /** How many things wait for the person, and what the one says that has waited longest. */
  readonly needs: number;
  readonly ask: string | null;
  readonly latest: {
    readonly kind: "work" | "chat";
    readonly id: string;
    readonly title: string;
  } | null;
  /** How many agents work. `null` when nobody can tell. */
  readonly working: number | null;
  /** When something happened there last. */
  readonly at: string | null;
}

// A question can wait in a piece of work, and a run that paused by itself waits as one thing.
const waitingIn = (row: WorkRow) =>
  waitsForPerson(row) ? Math.max(row.requests, row.pausedRunIds.length) : 0;

function lineOf({ rows: all, chats, ...project }: OneProject): ProjectLine {
  const rows = shownRows(all);
  const things = [
    ...rows.map((row) => ({
      kind: "work" as const,
      id: row.workId,
      title: row.title,
      at: row.updatedAt,
      needs: waitingIn(row),
      // What an agent asked may be part of it.
      ask: oneLine(row.now) || row.title,
      working: row.chats.filter(({ state }) => state === "working").length,
    })),
    ...chats.map(({ chatId, title, state, at }) => ({
      kind: "chat" as const,
      id: chatId,
      title,
      at,
      needs: Number(state === "needsYou"),
      ask: title,
      working: Number(state === "working"),
    })),
  ].toSorted((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const sum = (of: "needs" | "working") => things.reduce((count, one) => count + one[of], 0);
  const [latest] = things;
  return {
    ...project,
    needs: sum("needs"),
    ask: things.findLast(({ needs }) => needs > 0)?.ask ?? null,
    latest: latest ? { kind: latest.kind, id: latest.id, title: latest.title } : null,
    working: project.connected ? sum("working") : null,
    at: latest?.at ?? null,
  };
}

/** One line for each project: first what needs the person, then where agents work, then the newest. */
export const projectLines = (projects: readonly OneProject[]): readonly ProjectLine[] =>
  projects
    .map(lineOf)
    .toSorted(
      (a, b) =>
        b.needs - a.needs ||
        (b.working ?? 0) - (a.working ?? 0) ||
        Date.parse(b.at ?? "1970") - Date.parse(a.at ?? "1970") ||
        a.name.localeCompare(b.name),
    );

/**
 * The sentence under the title: how much waits in all projects together. `away` are the computers
 * that could not be asked, where something may wait too.
 */
export function needsWords(
  lines: readonly Pick<ProjectLine, "needs" | "connected">[],
  away: readonly string[],
): string {
  const all = lines.reduce((count, { needs }) => count + needs, 0);
  if (all === 0) {
    return away.length === 0 && lines.every(({ connected }) => connected)
      ? "Nothing needs you right now."
      : "Nothing needs you, as far as the app knows.";
  }
  return counted(all, "thing needs you", "things need you");
}
