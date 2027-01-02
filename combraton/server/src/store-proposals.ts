// The changes that agents proposed, as they are saved. A line stays for good: it is the log of who asked
// for what, and what the person decided.
import { AgentId, Workflow } from "@combraton/drawing";
import { ChangedStep, TakenBack } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type * as SqlClient from "effect/sql/SqlClient";

import { notFound } from "./errors.ts";
import { typedGoalOf } from "./goal.ts";
import type { WorkRecord } from "./records.ts";
import { type Answer, cannotRead, cannotSave, inOneGo, readEach } from "./store-rows.ts";

const textOrNull = Schema.NullOr(Schema.String);
const json = Schema.fromJsonString;

const sentences = Schema.Array(Schema.String);

/** What a press changed: the drawing before it and after it, and the answers that stood in it before. */
const Done = Schema.Struct({
  before: Workflow,
  workflow: Workflow,
  values: Schema.Record(Schema.String, Schema.String),
  /** The steps that it changed, with their names then. An older app did not save them. */
  steps: Schema.optionalKey(Schema.Array(ChangedStep)),
});

const SentAs = Schema.Literals(["applied", "takenBack"]);

const line = {
  proposalId: Schema.String,
  workId: Schema.String,
  /** The run whose drawing it changes. `null` for the drawing of the work, which the next run takes. */
  runId: textOrNull,
  agent: AgentId,
  /** The agent's words. */
  why: Schema.String,
  /** The person's words before it. `null` when they could not be read. */
  asked: textOrNull,
  madeAt: Schema.String,
  // "unknown" is worked out each time and never saved.
  state: Schema.Literals(["open", "replaced", "applied", "dismissed", "takenBack"]),
  decidedAt: textOrNull,
  /** What it does, in our sentences, and how many commands it brings. Once applied, what was done. */
  changes: json(sentences),
  commands: Schema.Int,
  /** What taking it back did. `null` before it, and where an older app did it: nobody knows it there. */
  takenBack: Schema.NullOr(json(TakenBack)),
};
const lineKeys = {
  proposalId: "proposal_id",
  workId: "work_id",
  runId: "run_id",
  madeAt: "made_at",
  decidedAt: "decided_at",
  changes: "changes_json",
  takenBack: "taken_back_json",
} as const;

/** A proposal without the drawings of the agent, for lists and pages. */
const ProposalLine = Schema.Struct({
  ...line,
  sentAs: Schema.NullOr(SentAs),
  /** The steps that "Apply" really changed. `null` before it, and where an older app applied it. */
  steps: Schema.NullOr(json(Schema.Array(ChangedStep))),
  /** The drawing that "Apply" made. `null` for one that is not applied now. */
  made: Schema.NullOr(json(Workflow)),
}).pipe(
  Schema.encodeKeys({ ...lineKeys, sentAs: "sent_as", steps: "steps_json", made: "made_json" }),
);
export type ProposalLine = typeof ProposalLine.Type;

/** One change of a drawing that an agent proposed. */
export const ProposalRecord = Schema.Struct({
  ...line,
  /** The newest run of the work by then, or `null`. After another one, the drawing of the work is taken. */
  lastRunId: textOrNull,
  /** The drawing that the agent saw. */
  before: json(Workflow),
  workflow: json(Workflow),
  /** The goal that the person had typed by then. `null` for the drawing of a run, and in an old one. */
  goal: textOrNull,
  /**
   * What the runner was last asked to do for it. It is saved before the runner hears of it. Only the
   * log of the run tells whether it was done, also after a stop of the app in between.
   */
  sent: Schema.NullOr(
    json(
      Schema.Struct({
        as: SentAs,
        ...Done.fields,
        changes: sentences,
        commands: Schema.Int,
        /** What cannot go along. An older app did not save it. */
        left: Schema.optionalKey(TakenBack.fields.left),
      }),
    ),
  ),
  /** What "Apply" really changed. It can be only a part of the proposal. */
  done: Schema.NullOr(json(Done)),
}).pipe(
  Schema.encodeKeys({
    ...lineKeys,
    lastRunId: "last_run_id",
    before: "before_json",
    workflow: "workflow_json",
    sent: "sent_json",
    done: "done_json",
  }),
);
export type ProposalRecord = typeof ProposalRecord.Type;

/** Whether the person typed another goal since the agent looked. Of an old proposal nobody knows it. */
export const hasOtherGoal = ({ goal }: ProposalRecord, work: WorkRecord) =>
  goal !== null && goal !== typedGoalOf(work);

/** The part of the store that knows the proposals. */
export interface ProposalRows {
  readonly proposal: (proposalId: string) => Answer<ProposalRecord>;
  /** All of one piece of work, the newest first, without the drawings of the agent. */
  readonly proposalLines: (workId: string) => Answer<readonly ProposalLine[]>;
  /** The one that waits for the person, without any drawing. Each update of a page reads it. */
  readonly openProposal: (workId: string) => Answer<ProposalLine | null>;
  /** Those of a run that the runner was asked to do, the newest first. */
  readonly proposalsSent: (run: {
    readonly workId: string;
    readonly runId: string;
  }) => Answer<readonly ProposalRecord[]>;
  /** Saves a new one. It takes the place of the open one of its work, which stays as "replaced". */
  readonly addProposal: (proposal: ProposalRecord) => Answer<void>;
  readonly changeProposal: (
    proposalId: string,
    change: (proposal: ProposalRecord) => ProposalRecord,
  ) => Answer<void>;
}

const readProposal = Schema.decodeUnknownEffect(ProposalRecord);
const readLine = Schema.decodeUnknownEffect(ProposalLine);
const writeProposal = Schema.encodeEffect(ProposalRecord);

const lineColumns = [
  "proposal_id, work_id, run_id, agent, why, asked, made_at, state, decided_at, changes_json, commands",
  "taken_back_json",
  "json_extract(sent_json, '$.as') AS sent_as",
  "json_extract(done_json, '$.steps') AS steps_json",
  "CASE state WHEN 'applied' THEN json_extract(done_json, '$.workflow') END AS made_json",
].join(", ");

type Several = "proposalLines" | "openProposal" | "proposalsSent";

const readSeveral = (sql: SqlClient.SqlClient): Pick<ProposalRows, Several> => {
  const columns = sql.literal(lineColumns);
  return {
    proposalLines: Effect.fn("Store.proposalLines")(function* (workId: string) {
      const rows = yield* sql`
        SELECT ${columns} FROM proposals WHERE work_id = ${workId} ORDER BY rowid DESC
      `.pipe(Effect.catch(cannotRead));
      return yield* readEach(rows, readLine);
    }),
    openProposal: Effect.fn("Store.openProposal")(function* (workId: string) {
      const rows = yield* sql`
        SELECT ${columns} FROM proposals WHERE work_id = ${workId} AND state = 'open'
      `.pipe(Effect.catch(cannotRead));
      const [open = null] = yield* readEach(rows, readLine);
      return open;
    }),
    proposalsSent: Effect.fn("Store.proposalsSent")(function* ({ workId, runId }) {
      const rows = yield* sql`
        SELECT * FROM proposals
        WHERE work_id = ${workId} AND run_id = ${runId} AND sent_json IS NOT NULL
        ORDER BY rowid DESC
      `.pipe(Effect.catch(cannotRead));
      return yield* readEach(rows, readProposal);
    }),
  };
};

/** The proposals in our own database file. */
export const storeProposals = (sql: SqlClient.SqlClient): ProposalRows => {
  const proposal = Effect.fn("Store.proposal")(function* (proposalId: string) {
    const [row] = yield* sql`SELECT * FROM proposals WHERE proposal_id = ${proposalId}`.pipe(
      Effect.catch(cannotRead),
    );
    if (row === undefined) return yield* notFound("proposal");
    return yield* readProposal(row).pipe(Effect.catch(cannotRead));
  });
  return {
    ...readSeveral(sql),
    proposal,
    addProposal: Effect.fn("Store.addProposal")(function* (record: ProposalRecord) {
      const row = yield* writeProposal(record).pipe(Effect.catch(cannotSave));
      const { workId, madeAt } = record;
      yield* sql`
        UPDATE proposals SET state = 'replaced', decided_at = ${madeAt}
        WHERE work_id = ${workId} AND state = 'open'
      `.pipe(Effect.catch(cannotSave));
      yield* sql`INSERT INTO proposals ${sql.insert(row)}`.pipe(Effect.catch(cannotSave));
    }, inOneGo(sql)),
    changeProposal: Effect.fn("Store.changeProposal")(function* (
      proposalId: string,
      change: (record: ProposalRecord) => ProposalRecord,
    ) {
      const row = yield* writeProposal(change(yield* proposal(proposalId))).pipe(
        Effect.catch(cannotSave),
      );
      yield* sql`UPDATE proposals SET ${sql.update(row)} WHERE proposal_id = ${proposalId}`.pipe(
        Effect.catch(cannotSave),
      );
    }, inOneGo(sql)),
  };
};
