// The calls that go on answering, as they go over the wire.
import type { CallAnswer, CallInput } from "../src/views/index.ts";
import { example } from "./examples.ts";

type Watching = "watchAllWork" | "watchWork" | "watchCheck" | "watchTelegram";

/** One example of each call that a page watches. */
export const watching: {
  readonly [Name in Watching]: {
    readonly input: CallInput<Name>;
    readonly answer: CallAnswer<Name>;
  };
} = {
  watchAllWork: { input: {}, answer: { type: "whole", rows: [example.row] } },
  watchWork: { input: { workId: "work-1" }, answer: { type: "whole", work: example.work } },
  watchCheck: {
    input: { runId: "run-1", stepId: "tests" },
    answer: {
      atWork: {
        round: 2,
        startedAt: "2026-12-24T10:00:00.000Z",
        printedAt: "2026-12-24T10:00:07.000Z",
        text: "1 failed\n",
        isCut: true,
      },
    },
  },
  watchTelegram: { input: {}, answer: example.telegram },
};
