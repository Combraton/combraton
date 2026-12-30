// What is saved of a piece of work and of its runs: one record for one row of a table.
import { AgentId, Workflow } from "@combraton/drawing";
import {
  BegunFrom,
  BranchedFrom,
  DrawingCheck,
  FileChange,
  LastChanged,
  Origin,
  PathName,
  ProjectSetup,
  Receipt,
  RunView,
  StepWriting,
  Trouble,
} from "@combraton/drawing/views";
import { FilePoint, NumberedRunEvent, RunInput } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

const textOrNull = Schema.NullOr(Schema.String);
const json = Schema.fromJsonString;

// Something we can make again. A version that cannot read what an older one saved makes it anew.
const canBeMadeAgain = <S extends Schema.Top>(schema: S) =>
  Schema.NullOr(json(schema)).pipe(Schema.catchDecoding(() => Effect.succeedSome(null)));

/** A copy of the project that an agent drew in. */
export const DrawingCopy = Schema.Struct({
  drawingId: Schema.String,
  folder: Schema.String,
  /** Its files before the agent began. */
  start: FilePoint,
  /** The chat that works in it. `null` before the agent has one. */
  chatId: textOrNull,
});
export type DrawingCopy = typeof DrawingCopy.Type;

/** The last time that an agent drew or changed a drawing. */
export const ByAgent = Schema.Struct({
  /** Names its folder and each of its answers. */
  drawingId: Schema.String,
  agent: AgentId,
  /** `null` is the person's usual one. */
  model: textOrNull,
  /** What the person wanted different. Empty when there was no drawing yet. */
  words: Schema.String,
  chatId: textOrNull,
  startedAt: Schema.String,
  /** When it was through, with a drawing or without one. It is missing while it draws. */
  endedAt: Schema.optionalKey(Schema.String),
  /** Its copy of the project, and those of drawings before it that could not go yet. */
  copies: Schema.Array(DrawingCopy),
  /** What the checker did with its drawing. Missing before its first answer. */
  checker: Schema.optionalKey(DrawingCheck),
  /** Why no drawing came out of it. */
  trouble: Schema.NullOr(Schema.Struct({ message: Schema.String, nextAction: Schema.String })),
  mends: Schema.optionalKey(StepWriting),
});
export type ByAgent = typeof ByAgent.Type;

/** Something that the person typed for a work before its run. */
export const Written = Schema.Struct({
  text: Schema.String,
  /** The question of the blank that they filled with it. It is missing where it is their goal. */
  asked: Schema.optionalKey(Schema.String),
  /** The id of that blank. */
  blank: Schema.optionalKey(Schema.String),
  /** When they typed it. It is missing only in a folder of a version that was never released. */
  at: Schema.optionalKey(Schema.String),
});
export type Written = typeof Written.Type;

/** The chat in which the person asks about the whole workflow. It is no chat of a step. */
export const WorkflowChat = Schema.Struct({
  chatId: Schema.String,
  /** Its own copy of the project. */
  folder: Schema.String,
  /**
   * From when until when that copy was made. Missing when nobody knows it, or when there is no copy:
   * it goes with the work into the archive.
   */
  copied: Schema.optionalKey(Schema.Struct({ from: Schema.String, until: Schema.String })),
  /** It began before there was a drawing, and its agent was not told yet that one came. */
  lacksDrawing: Schema.optionalKey(Schema.Literal(true)),
});
export type WorkflowChat = typeof WorkflowChat.Type;

/** A piece of work as it is saved. What its runs do is not here. */
export const WorkRecord = Schema.Struct({
  workId: Schema.String,
  projectId: Schema.String,
  goal: Schema.String,
  title: Schema.String,
  origin: json(Origin),
  drawingState: Schema.Literals(["drawing", "couldNotDraw", "draft"]),
  /** `null` when no agent ever drew here. */
  byAgent: Schema.NullOr(json(ByAgent)),
  startedFromChat: textOrNull,
  /** The card that is this chat. */
  startedFromStep: textOrNull,
  workflow: Schema.NullOr(json(Workflow)),
  values: json(Schema.Record(Schema.String, Schema.String)),
  /** The number of `workflow` with `values`. Only the store changes it. */
  version: Schema.Int,
  sentBack: Schema.Int,
  lastChange: textOrNull,
  /** Of the change that `lastChange` tells of. `null` for a sentence of an older app. */
  lastChanged: Schema.NullOr(json(LastChanged)),
  /**
   * All that the person typed for this work, the oldest first. `null` when nobody can tell: they also
   * wrote into the drawing by hand, or the work is from before the app kept this.
   */
  written: Schema.NullOr(json(Schema.Array(Written))),
  /** Whether somebody edited the drawing or an answer in it, and not only an agent. */
  changedByHand: Schema.BooleanFromBit,
  /** When they last did. A proposal that was taken back is no edit. */
  changedByHandAt: textOrNull,
  /**
   * The draft that goes to the archive when this work has its first drawing, with the number of the
   * drawing that the person saw there. `null` when there is none, or when that is done. `stays` says
   * why it did not go. Then it never does.
   */
  replaces: Schema.NullOr(
    json(
      Schema.Struct({
        workId: Schema.String,
        seen: Schema.Int,
        stays: Schema.optionalKey(Schema.String),
      }),
    ),
  ),
  /** `null` before the first words there, as in all work from before there were such chats. */
  workflowChat: Schema.NullOr(json(WorkflowChat)),
  archived: Schema.BooleanFromBit,
  createdAt: Schema.String,
  updatedAt: Schema.String,
}).pipe(
  Schema.encodeKeys({
    workId: "work_id",
    projectId: "project_id",
    origin: "origin_json",
    drawingState: "drawing_state",
    byAgent: "by_agent_json",
    startedFromChat: "started_from_chat",
    startedFromStep: "started_from_step",
    workflow: "workflow_json",
    values: "values_json",
    sentBack: "sent_back",
    lastChange: "last_change",
    lastChanged: "last_changed_json",
    written: "written_json",
    changedByHand: "changed_by_hand",
    changedByHandAt: "changed_by_hand_at",
    replaces: "replaces_json",
    workflowChat: "workflow_chat_json",
    createdAt: "created_at",
    updatedAt: "updated_at",
  }),
);
export type WorkRecord = typeof WorkRecord.Type;

/** What a run has from the one that it left at a step, besides what the runner is told. */
export const TakenOver = Schema.Struct({
  /** The files that it starts with. */
  files: FilePoint,
  /** How the steps it took over ended there. Their numbers are below 1: before its own events. */
  events: Schema.Array(NumberedRunEvent),
});
export type TakenOver = typeof TakenOver.Type;

/**
 * What the runner is told of a run, always with the drawing that holds now. Its folder comes later,
 * because making one can take minutes.
 */
export const RunPlan = RunInput.mapFields(Struct.omit(["folder"])).mapFields(
  Struct.assign({
    taken: Schema.optionalKey(TakenOver),
    /** What the person had typed for the work when this run began. Missing when nobody can tell. */
    wroteBefore: Schema.optionalKey(Schema.Array(Written)),
    /** The step of an older run where this one began. Missing when it began at the first step. */
    begunFrom: Schema.optionalKey(BegunFrom),
    /** The due time for which the schedule of the work started it. Missing in every other run. */
    dueAt: Schema.optionalKey(Schema.String),
    /**
     * What gets its folder ready, as it was at the press or at the yes to the schedule. Missing in runs
     * from before this was kept.
     */
    setup: Schema.optionalKey(ProjectSetup),
  }),
);
export type RunPlan = typeof RunPlan.Type;

/** What the runner is given for a run in this folder. */
export const inputOf = ({ plan }: { readonly plan: RunPlan }, folder: string): RunInput => {
  const { taken: _taken, wroteBefore: _wrote, begunFrom: _begun, ...others } = plan;
  const { dueAt: _dueAt, setup: _setup, ...input } = others;
  return { ...input, folder };
};

/** Why the server itself had to stop a run, because the runner does not have it, or not any more. */
export const ServerTrouble = Schema.Struct({
  why: Trouble,
  text: Schema.String,
  output: textOrNull,
});
export type ServerTrouble = typeof ServerTrouble.Type;

/** What the server itself saw of a run. The events of the runner do not tell it. */
export const Seen = Schema.Struct({
  /** The name of the files when somebody looked last. `null` when something happened since. */
  now: textOrNull,
  /** The steps whose agent got the earlier chat only as a text about it. */
  chatAsText: Schema.Array(Schema.String),
  /** How many files each step had changed when it asked something with this event, by its id. */
  changedWhenAsked: Schema.optionalKey(
    Schema.Record(Schema.String, Schema.Struct({ event: Schema.Int, changedFiles: Schema.Int })),
  ),
  /** A merge began, and nobody saw its end yet. After a crash only the person can clear this up. */
  merging: Schema.Boolean,
  /** What a merge answered, for a second click on it. */
  merged: Schema.NullOr(
    Schema.Struct({ files: Schema.Array(Schema.String), kept: Schema.NullOr(Schema.String) }),
  ),
  /** The drawing that the run began with. Missing when it was never changed. */
  begunWith: Schema.optionalKey(Workflow),
  /**
   * The number of the last event with a changed drawing that the work was told of. The log can be read
   * again, and the person may have drawn something else since. Missing when there was none.
   */
  followed: Schema.optionalKey(Schema.Int),
  /** The person changed the drawing, and nobody read yet whether the run went on after its end. */
  goingOn: Schema.optionalKey(Schema.Boolean),
  /** The person ended the run while its log could not be read, and it was not read since. */
  endedUnread: Schema.optionalKey(Schema.Boolean),
  /** The app ended the run, because it had worked for so many minutes as its schedule allows. */
  endedAtLimit: Schema.optionalKey(Schema.Int),
});
export type Seen = typeof Seen.Type;

/** A run at its start. */
export const nothingSeen: Seen = { now: null, chatAsText: [], merging: false, merged: null };

/** What a run had changed when its folder was removed, so that it can still be read. */
export const KeptChanges = json(
  Schema.Struct({
    state: Schema.String,
    files: Schema.Array(FileChange),
    submodulesChanged: Schema.optionalKey(Schema.Array(Schema.String)),
  }),
);

/** A run as it is saved. */
export const RunRecord = Schema.Struct({
  runId: Schema.String,
  workId: Schema.String,
  path: PathName,
  branchedFrom: Schema.NullOr(json(BranchedFrom)),
  plan: json(RunPlan),
  /** `null` until it is ready to work in. Before that the runner knows nothing of this run. */
  folder: textOrNull,
  /** The person removed the folder: all of it, or a try "begun" and left a part. `null`: it is there. */
  folderRemoved: Schema.NullOr(Schema.Literals(["begun", "done"])),
  trouble: Schema.NullOr(json(ServerTrouble)),
  startedAt: Schema.String,
  endedAt: textOrNull,
  mergedAt: textOrNull,
  /** What the page saw last, after `eventsSeen` events of the runner. */
  view: canBeMadeAgain(RunView),
  eventsSeen: Schema.Int,
  /** Made when the run ends, because the files in its folder can change afterwards. */
  receipt: canBeMadeAgain(Receipt),
  seen: json(Seen),
}).pipe(
  Schema.encodeKeys({
    runId: "run_id",
    workId: "work_id",
    branchedFrom: "branched_from_json",
    plan: "input_json",
    folderRemoved: "folder_removed",
    trouble: "trouble_json",
    startedAt: "started_at",
    endedAt: "ended_at",
    mergedAt: "merged_at",
    view: "view_json",
    eventsSeen: "events_seen",
    receipt: "receipt_json",
    seen: "seen_json",
  }),
);
export type RunRecord = typeof RunRecord.Type;

/** The folder in which the files of a run are, or `null` when it never had one or has none any more. */
export const folderNow = ({ folder, folderRemoved }: Pick<RunRecord, "folder" | "folderRemoved">) =>
  folderRemoved === null ? folder : null;
