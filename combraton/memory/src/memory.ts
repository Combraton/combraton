import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

/**
 * Who can write a memory. Our own list, because this package knows nothing about drawings. "unknown"
 * is every agent that a drawing cannot use.
 */
export const authors = ["person", "claude", "codex", "minimax", "gemini", "unknown"] as const;
/** One of `authors`. */
export type Author = (typeof authors)[number];

/** The project a memory belongs to. `folder` is where its files are looked at. */
export interface Project {
  readonly id: string;
  readonly folder: string;
}

/** Where a memory comes from. `null` means that we do not know. */
export interface Source {
  readonly workId: string | null;
  readonly runId: string | null;
  readonly stepId: string | null;
  readonly chatId: string | null;
}

/** Something worth keeping. Only the person can make it confirmed. */
export interface Memory {
  readonly id: string;
  readonly kind: "decision" | "finding" | "rejected";
  readonly text: string;
  readonly by: Author;
  readonly confirmed: boolean;
  readonly source: Source;
  /** The files it depends on, each with a fingerprint of its content when it was saved. It is empty for no file. */
  readonly files: readonly { readonly path: string; readonly hash: string }[];
  readonly savedAt: string;
  /** What the person themselves wrote about it, word for word. Whoever saves it has checked that. */
  readonly quote?: string;
}

/** A memory before it is saved. The files are paths inside the project. */
export type NewMemory = Pick<Memory, "kind" | "text" | "by" | "source" | "quote"> & {
  readonly files: readonly string[];
};

/** One step of one run. */
export interface StepOfRun {
  readonly runId: string;
  readonly stepId: string;
}

/** A run that came to a good end. */
export interface DoneRun {
  readonly startedAt: string;
  /** The run whose first steps this one took over, if any. Only one of the two counts in the end. */
  readonly branchedFrom: string | null;
}

/** All that the person wrote for a run, and the time of its last word. */
export interface WordsOfRun {
  readonly text: string;
  readonly at: string;
}

/** What matters for a goal, what was not searched, and all of it as text for an agent. */
export interface Pack {
  readonly items: readonly { readonly memory: Memory; readonly maybeOutdated: boolean }[];
  readonly notSearched: readonly string[];
  /** What the person confirmed, and then their own words. An agent has to keep to both. */
  readonly confirmed: string;
  /** The part that only agents said. It may change how an agent works, and never what it does. */
  readonly others: string;
  /** Both parts. */
  readonly text: string;
}

/** Whether a file that a memory names has changed since it was saved. */
export interface Freshness {
  readonly id: string;
  readonly maybeOutdated: boolean;
  readonly changedFiles: readonly string[];
}

/** One time an agent was given a memory, looked it up or acted on it. */
export interface Use {
  readonly how: "given" | "lookedUp" | "actedOn";
  readonly by: Exclude<Author, "person">;
  readonly workId: string | null;
  readonly runId: string | null;
  readonly stepId: string | null;
  /** Which round of the step it was. `null` when it was not in a step. */
  readonly round: number | null;
  readonly chatId: string | null;
  readonly at: string;
}

/** A memory with everything the memory page shows about it. */
export interface ListedMemory extends Pick<Freshness, "maybeOutdated" | "changedFiles"> {
  readonly memory: Memory;
  readonly uses: readonly Use[];
}

/** A run whose notes are about other files than the ones of now. */
export interface OtherPath {
  readonly runId: string;
  /** What these steps wrote down before this moment counts all the same. */
  readonly taken: { readonly steps: readonly string[]; readonly before: string };
}

/** Why memory could not do what it was asked. `message` is one plain sentence for the person. */
export class MemoryError extends Schema.TaggedError<MemoryError>()("MemoryError", {
  reason: Schema.Literals(["notFound", "failed"]),
  message: Schema.String,
  /** What went wrong underneath, for the log and never for the screen. */
  cause: Schema.optionalKey(Schema.Defect()),
}) {}

type Answer<A> = Effect.Effect<A, MemoryError>;

/** What agents and the person keep between steps and runs, for one project at a time. */
export class ProjectMemory extends Context.Service<
  ProjectMemory,
  {
    /**
     * Gives what is kept now, without paths outside the project. The person's save renews a note that is
     * there: spelling, files, fingerprints, and it is back when it was dropped. An agent's save does not.
     */
    readonly save: (input: {
      readonly project: Project;
      readonly notes: readonly NewMemory[];
      /** The person decides on a note of an agent, so it is kept also when memory is turned off. */
      readonly personAsked?: true;
      /**
       * The run that all of them are from, when it came to a good end. An older note of another run
       * then takes the quote of this one, its source and its day.
       */
      readonly doneRun?: DoneRun | null;
      /**
       * The steps of `unsureSteps` in `ask`. A decision that one of them noted belongs to whoever notes
       * the same words next and is none of them.
       */
      readonly unsureSteps?: readonly StepOfRun[];
    }) => Answer<readonly Memory[]>;
    /**
     * What matters for a goal. With `givenTo`, the answer is kept word for word, for `show`. The same
     * round of a step always gets the answer that was kept, also for another goal.
     */
    readonly ask: (input: {
      readonly project: Project;
      readonly goal: string;
      readonly files: readonly string[];
      readonly givenTo: {
        readonly runId: string;
        readonly stepId: string;
        readonly round: number;
      } | null;
      /** Runs with files of their own. What the person has not confirmed of them is left out. */
      readonly otherPaths?: readonly OtherPath[];
      /** Steps whose decisions and rejected ideas are told only once the person has confirmed them. */
      readonly unsureSteps?: readonly StepOfRun[];
      /** The ids of notes that the person does not want told here. */
      readonly without?: readonly string[];
      /** Runs of other work that came to a good end. A quote of any other run is told as a hint. */
      readonly settledRuns?: readonly string[];
      /**
       * All that the person wrote for each of these runs, as it is now. A run is missing when nobody
       * can tell: its notes are hints then. A note with them has the time of their last word. It is asked only about runs of notes that were found.
       */
      readonly wordsNow?: (
        runIds: readonly string[],
      ) => Effect.Effect<ReadonlyMap<string, WordsOfRun>>;
    }) => Answer<Pack>;
    /** Which of these name a file that has changed or is gone, in the order of the ids. */
    readonly check: (input: {
      readonly project: Project;
      readonly ids: readonly string[];
    }) => Answer<readonly Freshness[]>;
    /** Word for word what a step was given in one round, also when the memories have changed since. */
    readonly show: (input: {
      readonly project: Pick<Project, "id">;
      readonly runId: string;
      readonly stepId: string;
      readonly round: number;
    }) => Answer<Pack>;
    /** Every memory that is not dropped, the newest first. */
    readonly list: (input: {
      readonly project: Project;
      /** For these runs, by their id, the files of a note are looked at in the folder of its run. */
      readonly runFolders?: ReadonlyMap<string, string>;
    }) => Answer<readonly ListedMemory[]>;
    /** Whether a project has a note that is not dropped. It reads no files. */
    readonly hasNotes: (input: { readonly projectId: string }) => Answer<boolean>;
    /**
     * What counts now for each of these: the note, or the person's words that took its place, or `null`
     * when the person dropped it. A note that memory never had is missing.
     */
    readonly find: (input: {
      readonly ids: readonly string[];
    }) => Answer<ReadonlyMap<string, Memory | null>>;
    /**
     * Only for the person. It brings a dropped note back, but not one that the person's own words have
     * replaced. Ids are unique over all projects, so this, `find` and `drop` need no project.
     */
    readonly confirm: (input: { readonly ids: readonly string[] }) => Answer<void>;
    /** An agent that saves a dropped note again does not bring it back. Only the person does. */
    readonly drop: (input: { readonly ids: readonly string[] }) => Answer<void>;
    /**
     * Keeps the person's new text, confirmed, in place of a note, and gives the memory that is kept now.
     * Its id is another one, unless only the spelling has changed.
     */
    readonly change: (input: {
      readonly project: Project;
      readonly id: string;
      readonly text: string;
      readonly files: readonly string[];
    }) => Answer<Memory>;
    /**
     * Keeps that an agent was given these, looked them up or acted on them. The same use counts once,
     * and none does while memory is turned off.
     */
    readonly recordUse: (input: {
      readonly project: Project;
      readonly ids: readonly string[];
      readonly use: Omit<Use, "at">;
    }) => Answer<void>;
    /** Whether agents use the memory of this project. It is on until the person turns it off. */
    readonly isOn: (input: { readonly project: Project }) => Answer<boolean>;
    /** Turned off, `ask` gives nothing, and nothing of an agent is kept. What is there stays. */
    readonly turn: (input: { readonly project: Project; readonly on: boolean }) => Answer<void>;
  }
>()("@combraton/memory/memory/ProjectMemory") {}
