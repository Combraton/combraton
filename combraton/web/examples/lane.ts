// oxlint-disable effecttsgo/global-timers -- Plain examples with no Effect runtime.
// What a file of examples gives, and small helpers for answers that fail, wait or change.
import { CallError, type WorkView } from "@combraton/drawing/views";

import type { Calls, ProjectPage } from "../src/index.ts";

/** Some calls with the answers of an example. What is left out answers as in every example. */
export type Answers = Partial<Calls>;

/** The examples of one part of the product. The name of a work is its `workId`. */
export interface Lane {
  readonly works: readonly WorkView[];
  /** More names for a page that is no work, such as "memory-slow" for the memory. */
  readonly pages: Readonly<Record<string, ProjectPage | "projects" | "schedules" | "start">>;
  /** What one example answers in its own way, by its name. */
  readonly answers: Readonly<Record<string, Answers>>;
}

/** An answer that changes nothing, for a button that only has to work. */
export const nothing = () => Promise.resolve({});

/** A call that fails with these words. */
export const fails =
  (message: string, nextAction: string, reason: CallError["reason"] = "failed") =>
  () =>
    Promise.reject(new CallError({ reason, message, nextAction }));

/** Why no run can work in the person's home folder, in the words of the server. */
export const homeRefusal = {
  message: "~ is your home folder and not one project, so a run cannot work in it.",
  nextAction: "Open the folder of your project instead.",
  offer: "openFolder",
} as const;

/** A call that is refused in the person's home folder. */
export const inHomeFolder = () =>
  Promise.reject(new CallError({ reason: "notGit", ...homeRefusal }));

/** An answer that lets the person wait. */
export const slowly =
  <Value>(value: Value, milliseconds = 4000) =>
  () =>
    new Promise<Value>((resolve) => {
      setTimeout(() => resolve(value), milliseconds);
    });

/** Sends one update after the other, for a screen that must change while somebody looks. */
export const oneByOne =
  <Update>(updates: readonly Update[], milliseconds = 2000) =>
  (_input: unknown, onUpdate: (update: Update) => void) => {
    const timers = updates.map((update, index) =>
      setTimeout(() => onUpdate(update), index * milliseconds),
    );
    return () => timers.forEach(clearTimeout);
  };
