// The changes that agents proposed, as they are saved. A line stays for good: it is the log of who asked
// for what, and what the person decided.
import { AgentId, Workflow } from "@combraton/drawing";
import { ProposalState } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type * as SqlClient from "effect/sql/SqlClient";

import { notFound } from "./errors.ts";
import { type Answer, cannotRead, cannotSave, inOneGo, readEach } from "./store-rows.ts";

const textOrNull = Schema.NullOr(Schema.String);
const json = Schema.fromJsonString;

/** What a press changed: the drawing before it and after it, and the answers that stood in it before. */
const Done = Schema.Struct({
  before: Workflow,
  workflow: Workflow,
  values: Schema.Record(Schema.String, Schema.String),
});

/** One change of a drawing that an agent proposed. */
export const ProposalRecord = Schema.Struct({
  proposalId: Schema.String,
  workId: Schema.String,
  /** The run whose drawing it changes. `null` for the drawing of a work that has not run. */
  runId: textOrNull,
  agent: AgentId,
  /** The drawing that the agent saw. */
  before: json(Workflow),
  workflow: json(Workflow),
  /** The agent's words. */
  why: Schema.String,
  /** The person's words before it. `null` when they could not be read. */
  asked: textOrNull,
  madeAt: Schema.String,
  state: ProposalState,
  decidedAt: textOrNull,
  /**
   * What the runner was last asked to do for it. It is saved before the runner hears of it. Only the
   * log of the run tells whether it was done, also after a stop of the app in between.
   */
  sent: Schema.NullOr(
    json(Schema.Struct({ as: Schema.Literals(["applied", "takenBack"]), ...Done.fields })),
  ),
  /** What "Apply" really changed. It can be only a part of the proposal. */
  done: Schema.NullOr(json(Done)),
}).pipe(
  Schema.encodeKeys({
    proposalId: "proposal_id",
    workId: "work_id",
    runId: "run_id",
    before: "before_json",
    workflow: "workflow_json",
    madeAt: "made_at",
    decidedAt: "decided_at",
    sent: "sent_json",
    done: "done_json",
  }),
);
export type ProposalRecord = typeof ProposalRecord.Type;

/** The part of the store that knows the proposals. */
export interface ProposalRows {
  readonly proposal: (proposalId: string) => Answer<ProposalRecord>;
  /** All of one piece of work, the newest first. */
  readonly proposalsOf: (workId: string) => Answer<readonly ProposalRecord[]>;
  /** Saves a new one. It takes the place of the open one of its work, which stays as "replaced". */
  readonly addProposal: (proposal: ProposalRecord) => Answer<void>;
  readonly changeProposal: (
    proposalId: string,
    change: (proposal: ProposalRecord) => ProposalRecord,
  ) => Answer<void>;
}

const readProposal = Schema.decodeUnknownEffect(ProposalRecord);
const writeProposal = Schema.encodeEffect(ProposalRecord);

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
    proposal,
    proposalsOf: Effect.fn("Store.proposalsOf")(function* (workId: string) {
      const rows = yield* sql`
        SELECT * FROM proposals WHERE work_id = ${workId} ORDER BY rowid DESC
      `.pipe(Effect.catch(cannotRead));
      return yield* readEach(rows, readProposal);
    }),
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
