// The memory of a project.
import type { MemoryRow } from "@combraton/drawing/views";

import { type Answers, fails, type Lane, nothing, slowly } from "./lane.ts";

const from = { workId: "done", runId: "done-run-1", stepId: "read", chatId: "chat-read" };

/** The memory of the example project: confirmed, not confirmed, one in the person's words, and one that may be outdated. */
const memories: readonly MemoryRow[] = [
  {
    memoryId: "memory-1",
    kind: "finding",
    text: "All pickup messages go through src/notify/send.ts.",
    by: "claude",
    confirmed: true,
    maybeOutdated: true,
    changedFiles: ["src/notify/send.ts"],
    files: ["src/notify/send.ts"],
    savedAt: "2026-12-10T09:00:00.000Z",
    source: from,
    uses: [
      {
        how: "given",
        by: "codex",
        workId: "done",
        stepId: "build",
        chatId: "chat-build",
        at: "2026-12-24T10:16:00.000Z",
      },
      {
        how: "actedOn",
        by: "codex",
        workId: "done",
        stepId: "build",
        chatId: "chat-build",
        at: "2026-12-24T10:18:00.000Z",
      },
    ],
  },
  {
    memoryId: "memory-2",
    kind: "decision",
    text: "Use Postgres only. No second datastore.",
    by: "person",
    confirmed: true,
    maybeOutdated: false,
    changedFiles: [],
    files: [],
    savedAt: "2026-12-11T09:00:00.000Z",
    source: { workId: null, runId: null, stepId: null, chatId: null },
    uses: [],
  },
  {
    memoryId: "memory-3",
    kind: "rejected",
    text: "Trying again inside the web request was tried and rejected. It blocked the page.",
    by: "codex",
    confirmed: false,
    maybeOutdated: false,
    changedFiles: [],
    files: ["src/notify/send.ts"],
    savedAt: "2026-12-12T09:00:00.000Z",
    source: from,
    uses: [],
  },
  {
    memoryId: "memory-4",
    kind: "decision",
    text: "Write to customers in English and Hindi.",
    by: "claude",
    confirmed: false,
    maybeOutdated: false,
    changedFiles: [],
    files: [],
    savedAt: "2026-12-09T09:00:00.000Z",
    source: from,
    uses: [],
    quote: "Every message to a customer goes out in English and in Hindi.",
  },
];

/** What somebody dictates is long, and an answer that they chose stands in its place. */
export const dictated =
  "Okay, so the first thing is the message when a parcel is ready, it goes out twice at the moment and people are annoyed, please find out why. While you are at it, some background, because more work like this will come. We have four counters, and every counter has its own opening hours, so never write a time into a message that does not come from the counter itself. Every message to a customer goes out in English and in Hindi, first English, then Hindi, and both in one message, because two messages cost us twice. We had a long talk with the counters about it and they all want it that way. The names of the streets stay as they are, please do not translate them. Later there will be reminders too, but not now. [Asked: What should happen when a phone number is wrong? Chose: Tell the counter, and do not try again] [Later:] And no smileys, my brother put them in and I took them out again.";

// What agents wrote in one busy week, for a look at a longer list.
const many: readonly MemoryRow[] = Array.from({ length: 12 }, (_, at) => {
  const memory = memories[at % memories.length] ?? memories[0];
  return memory ? { ...memory, memoryId: `many-${at}`, text: `${memory.text} (${at + 1})` } : [];
}).flat();

/** How the server answers about the memory. */
export const memoryAnswers = {
  listMemory: () => Promise.resolve({ isOn: true, memories }),
  saveMemory: () => Promise.resolve({ memoryId: "memory-5" }),
  decideMemory: nothing,
  changeMemory: () => Promise.resolve({ memoryId: "memory-6" }),
  turnMemory: nothing,
} satisfies Answers;

/** The examples of the memory. */
export const memory: Lane = {
  works: [],
  pages: {
    memory: "memory",
    "memory-slow": "memory",
    "memory-empty": "memory",
    "memory-many": "memory",
    "memory-dictated": "memory",
    "memory-fails": "memory",
  },
  answers: {
    "memory-slow": { listMemory: slowly({ isOn: true, memories }) },
    "memory-empty": { listMemory: () => Promise.resolve({ isOn: true, memories: [] }) },
    "memory-dictated": {
      listMemory: () =>
        Promise.resolve({
          isOn: true,
          memories: memories
            .map((one) => (one.quote ? { ...one, quote: dictated } : one))
            .toReversed(),
        }),
    },
    "memory-many": { listMemory: () => Promise.resolve({ isOn: false, memories: many }) },
    "memory-fails": {
      listMemory: fails(
        "The memory could not be read.",
        "Look in the app's own log for the reason.",
      ),
    },
  },
};
