// The cards on the page of a project: what each says, and whether it stands under Earlier or Now.
import { notAllChecked, oneLine } from "@combraton/drawing";
import type { NoteFromWork, ProjectWork, StepState, WorkRow } from "@combraton/drawing/views";

import { type StateLook, workLook } from "../parts/state-word.tsx";
import { counted } from "../receipt/words.ts";
import { isOver, progressWords, shownRows, waitsForPerson } from "../sidebar/rows.ts";
import { type DrawnSmall, drawnSmall } from "./drawn-small.ts";

/** A normal chat of the project that no piece of work holds. */
export interface ProjectChat {
  readonly chatId: string;
  readonly title: string;
  readonly state: StepState;
  /** When something happened in it last. */
  readonly at: string;
}

/** One piece of work, or a chat, as a card. */
export interface ProjectCard {
  readonly key: string;
  readonly kind: "work" | "chat";
  /** Of the work or the chat. */
  readonly id: string;
  readonly title: string;
  readonly look: StateLook;
  readonly at: string;
  /** Whether nothing more happens in it by itself. */
  readonly isOver: boolean;
  readonly waits: boolean;
  /** One line of what came out of it. */
  readonly result: string | null;
  readonly goal: string | null;
  /** `null` while there is no drawing, or none is here yet. */
  readonly drawing: DrawnSmall | null;
  readonly given: readonly NoteFromWork[];
}

// The app knows of a command only its name and its words, so it says "tests" only where they do.
function provedWords({ checks, proved }: ProjectWork): string {
  if (proved.length === 0) return "no check passed";
  if (proved.length < checks) return `${proved.length} of ${checks} checks passed`;
  if (proved.every(({ name, command }) => /\btests?\b/i.test(`${name} ${command}`))) {
    return "tests passed";
  }
  return proved.length === 1 ? "check passed" : "checks passed";
}

function endedLook(row: WorkRow, work: ProjectWork | undefined): StateLook {
  if (work === undefined || (!work.merged && row.state === "ended")) return workLook(row.state);
  const { merged, changesFiles, checks, proved } = work;
  if (checks === 0 && merged) return { word: "Merged, not checked", tone: "quiet" };
  const finished = changesFiles ? "Finished, not merged" : "Finished";
  const word = merged ? "Merged" : finished;
  // The server's sentence about the path that counts says it, and the small space says what is open.
  if (row.now.includes(notAllChecked)) {
    return { word: `${word} · not everything was checked`, tone: "quiet" };
  }
  if (checks === 0) return { word, tone: "quiet" };
  // Green says that it is proved. A check that did not pass leaves something open, and so does a run
  // that was given up.
  const isProved = proved.length === checks && row.state !== "ended";
  const tone = isProved ? "proved" : "quiet";
  return { word: `${word} · ${provedWords(work)}`, tone };
}

function lookOf(row: WorkRow, work: ProjectWork | undefined): StateLook {
  if (isOver(row)) return endedLook(row, work);
  const { word, tone } = workLook(row.state);
  if (row.state === "draft") return { word: "Draft, not run yet", tone };
  if (row.requests > 0) {
    const waiting = counted(row.requests, "thing needs you", "things need you");
    return { word: waiting, tone: "needsYou" };
  }
  const progress = progressWords(row);
  return { word: progress === null ? word : `${word}, ${progress}`, tone };
}

const workCard = (row: WorkRow, work: ProjectWork | undefined): ProjectCard => ({
  key: `work ${row.workId}`,
  kind: "work",
  id: row.workId,
  title: row.title,
  look: lookOf(row, work),
  at: row.updatedAt,
  isOver: isOver(row),
  waits: waitsForPerson(row),
  // An agent wrote it.
  result: work?.result ? oneLine(work.result) : null,
  goal: work?.goal || null,
  drawing: work ? drawnSmall(work) : null,
  given: work?.given ?? [],
});

const oneStep: DrawnSmall = {
  steps: [{ id: "chat", kind: "agent", after: [], tone: null }],
  loops: [],
};

const restingChat: Partial<Record<StepState, StateLook>> = {
  done: { word: "Finished, not checked", tone: "quiet" },
};

function chatCard({ chatId, title, state, at }: ProjectChat): ProjectCard {
  const rests = state === "done" || state === "stopped" || state === "failed";
  const look = restingChat[state] ?? workLook(state);
  const tone = look.tone === "quiet" || look.tone === "stopped" ? null : look.tone;
  return {
    key: `chat ${chatId}`,
    kind: "chat",
    id: chatId,
    title,
    look,
    at,
    isOver: rests,
    waits: state === "needsYou",
    result: null,
    goal: null,
    drawing: { ...oneStep, steps: oneStep.steps.map((step) => ({ ...step, tone })) },
    given: [],
  };
}

const newest = (a: ProjectCard, b: ProjectCard) => Date.parse(b.at) - Date.parse(a.at);

/**
 * All cards of a project. `works` is `null` until the server has told of drawings and results: what
 * the rows say is there before.
 */
export function projectCards(
  projectId: string,
  rows: readonly WorkRow[],
  works: readonly ProjectWork[] | null,
  chats: readonly ProjectChat[],
): { readonly now: readonly ProjectCard[]; readonly earlier: readonly ProjectCard[] } {
  const known = new Map((works ?? []).map((work) => [work.workId, work]));
  const cards = [
    ...shownRows(rows.filter((row) => row.projectId === projectId)).map((row) =>
      workCard(row, known.get(row.workId)),
    ),
    ...chats.map(chatCard),
  ];
  return {
    now: cards
      .filter((card) => !card.isOver)
      .toSorted((a, b) => Number(b.waits) - Number(a.waits) || newest(a, b)),
    earlier: cards.filter((card) => card.isOver).toSorted(newest),
  };
}
