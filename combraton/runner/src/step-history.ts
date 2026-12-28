import type { RequestAnswer } from "@combraton/drawing/views";

import type { FilePoint } from "./folders.ts";
import type { RunEvent } from "./run-events.ts";
import type { StepEnd } from "./slot.ts";

/** How the last round of a step came out. "reused" was taken over from a first path. */
export type Finished =
  | { readonly kind: "agent"; readonly end: StepEnd }
  | {
      readonly kind: "check";
      readonly command: string;
      readonly exitCode: number | null;
      readonly output: string;
    }
  | { readonly kind: "question"; readonly answer: RequestAnswer }
  | { readonly kind: "reused"; readonly result: string; readonly said: string };

/** Why a step starts, for its brief: what is different from the last time. */
export interface Reason {
  /**
   * "again": something before it was done again. "goOn": the person lets it go on where it stopped.
   * "redo": the person wants it done again.
   */
  readonly how: "first" | "again" | "sentBack" | "goOn" | "redo";
}

/** A round that started and has not ended. A question has no brief and no files. */
export interface Working {
  readonly brief: string | null;
  readonly filesBefore: FilePoint | null;
  readonly chatId: string | null;
  /** Its agent crashed once and a second one works on it. */
  readonly restarted: boolean;
  readonly requestId: string | null;
}

/** What a review or a check wants changed. */
export interface Complaint {
  /** The id of that review or check. */
  readonly from: string;
  readonly text: string;
}

/** What happened to one step so far. */
export interface StepHistory {
  /**
   * An agent of it was about to start, it started, or its result was taken over. That stays so for
   * good, also when it is sent back or its start failed, because nobody can undo it for sure.
   */
  readonly begun: boolean;
  readonly rounds: number;
  readonly working: Working | null;
  /** An agent that was about to start. Nothing followed, so the app was stopped at that moment. */
  readonly starting: Extract<RunEvent, { type: "stepStarting" }> | null;
  readonly finished: Finished | null;
  /** The person goes on although a check failed or a review wants changes. */
  readonly letThrough: boolean;
  /** The person wants this mended by an earlier step, with these words. */
  readonly mend: string | null;
  /** The newest chat of this step in this run. */
  readonly chatId: string | null;
  /** The files before its round, also when it was stopped and went on since. */
  readonly filesBefore: FilePoint | null;
  readonly reason: Reason;
  /**
   * Why a review or a check sent its work back. It stays until a round that was told so is done. What
   * the person said of it is in `said`.
   */
  readonly mustChange: readonly Complaint[];
}

/** A step of which nothing has happened yet. */
export const untouched: StepHistory = {
  begun: false,
  rounds: 0,
  working: null,
  starting: null,
  finished: null,
  letThrough: false,
  mend: null,
  chatId: null,
  filesBefore: null,
  reason: { how: "first" },
  mustChange: [],
};
