// What the memory page says about a note, and which notes a search or a filter leaves.
import { showSentence } from "@combraton/drawing";
import type { MemoryRow, MemoryUse, NoteAuthor, NoteKind, WorkRow } from "@combraton/drawing/views";

import { agentNames } from "../parts/agent-mark.tsx";

/** The words on the button under an answer, and on what it opens. */
export const saveToMemory = "Save to memory";

/** What a note is, in the word on its badge. */
export const kindNames: Readonly<Record<NoteKind, string>> = {
  decision: "Decision",
  finding: "Finding",
  rejected: "Rejected",
};

/** The person's own words behind a note, which the agents are told as theirs. */
export const youSaid = (quote: string): string => `You said: “${showSentence(quote)}”`;

/** The groups that the person can look at. Each note is in "all" and in one or more others. */
export const filters = {
  all: { label: "All", has: () => true },
  decision: { label: "Decisions", has: ({ kind }: MemoryRow) => kind === "decision" },
  finding: { label: "Findings", has: ({ kind }: MemoryRow) => kind === "finding" },
  rejected: { label: "Rejected", has: ({ kind }: MemoryRow) => kind === "rejected" },
  unconfirmed: {
    label: "Not confirmed",
    has: ({ confirmed, quote }: MemoryRow) => !confirmed && quote === undefined,
  },
  outdated: { label: "May be out of date", has: (row: MemoryRow) => row.maybeOutdated },
} as const;

/** The name of a group of notes. */
export type Filter = keyof typeof filters;

/** The notes with every word of the search in their text, a quote, their files or their author's name. */
export function found(memories: readonly MemoryRow[], search: string): readonly MemoryRow[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return memories.filter((memory) => {
    const all = [memory.text, memory.quote ?? "", writer(memory.by), ...memory.files]
      .join("\n")
      .toLowerCase();
    return words.every((word) => all.includes(word));
  });
}

// Who wrote a note.
const writer = (by: NoteAuthor): string => (by === "person" ? "You" : agentNames[by]);

/** Who wrote a note, after other words. Only what is no name begins with a small letter there. */
export const writerInSentence = (by: NoteAuthor): string =>
  by === "person" || by === "unknown" ? writer(by).toLowerCase() : writer(by);

const times = (count: number) => (count === 1 ? "once" : count === 2 ? "twice" : `${count} times`);

const ways: readonly { readonly how: MemoryUse["how"]; readonly say: string }[] = [
  { how: "given", say: "given to an agent" },
  { how: "lookedUp", say: "looked up" },
  { how: "actedOn", say: "acted on" },
];

/** "Given to an agent 3 times, acted on once". */
export function usesLine(uses: readonly MemoryUse[]): string {
  const said = ways.flatMap(({ how, say }) => {
    const count = uses.filter((use) => use.how === how).length;
    return count === 0 ? [] : [`${say} ${times(count)}`];
  });
  if (said.length === 0) return "No agent has used it yet";
  const line = said.join(", ");
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/** Where something happened: a step of a piece of work, or a chat. */
export interface Place {
  readonly workId: string | null;
  readonly stepId: string | null;
  readonly chatId: string | null;
}

/** The place in words: 'the step "Build the queue" of "Pickup messages"', or "a chat". */
export function placeName(place: Place, rows: readonly WorkRow[]): string | null {
  const { workId, stepId, chatId } = place;
  if (workId === null) {
    // The agent that draws is given notes before there is any step.
    if (stepId === "drawing") return "a drawing";
    return chatId === null ? null : "a chat";
  }
  const work = rows.find((row) => row.workId === workId);
  if (!work) return "earlier work";
  const step = work.chats.find((chat) => chat.stepId === stepId)?.name;
  return step ? `the step “${step}” of “${work.title}”` : `“${work.title}”`;
}

/** Where a note is from, in the few words beside its badge, or `null` when nobody knows. */
export function sourceWords(
  { by, source }: Partial<Pick<MemoryRow, "by" | "source">>,
  rows: readonly WorkRow[],
): string | null {
  if (by === "person") return "You added this";
  if (source === undefined) return null;
  const work = rows.find((row) => row.workId === source.workId);
  if (!work) return source.workId === null && source.chatId !== null ? "A chat" : null;
  const step = work.chats.find((chat) => chat.stepId === source.stepId)?.name;
  return step === undefined ? work.title : `${work.title} · ${step}`;
}

const did: Readonly<Record<MemoryUse["how"], string>> = {
  given: "was given it",
  lookedUp: "looked it up",
  actedOn: "acted on it",
};

/** The uses of a note, one line for each agent and place, the newest first. */
export function usesByPlace(uses: readonly MemoryUse[]) {
  const lines = new Map<string, { readonly use: MemoryUse; readonly count: number }>();
  for (const use of uses.toSorted((a, b) => b.at.localeCompare(a.at))) {
    const key = JSON.stringify([use.how, use.by, use.workId, use.stepId, use.chatId]);
    const before = lines.get(key);
    lines.set(key, { use: before?.use ?? use, count: (before?.count ?? 0) + 1 });
  }
  return [...lines].map(([key, { use, count }]) => ({
    key,
    use,
    says: `${agentNames[use.by]} ${did[use.how]}${count === 1 ? "" : ` ${times(count)}`}`,
  }));
}
