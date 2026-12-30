// The largest drawing: twenty steps with eight commands and two loops. As a draft, after its run, as a
// copy with another goal, and with a proposed change.
import type { AgentId, Step, Workflow } from "@combraton/drawing";

import type { Answers, Lane } from "./lane.ts";
import { pressFor, proposalWith, withProposal } from "./proposals.ts";
import { agreed, nextStart } from "./schedules.ts";
import { minute, runAt, step, work } from "./story.ts";

type Of<Kind extends Step["kind"]> = Extract<Step, { readonly kind: Kind }>;
type Drawn =
  | Pick<Of<"agent">, "kind" | "agent" | "files">
  | Pick<Of<"review">, "kind" | "agent">
  | Pick<Of<"check">, "kind" | "command">
  | Pick<Of<"question">, "kind">;

const reads = (agent: AgentId): Drawn => ({ kind: "agent", agent, files: "reads" });
const changes = (agent: AgentId): Drawn => ({ kind: "agent", agent, files: "changes" });
const judges = (agent: AgentId): Drawn => ({ kind: "review", agent });
const runs = (command: string): Drawn => ({ kind: "check", command });

const rows: readonly Readonly<Record<string, Drawn>>[] = [
  { "Read the payment code": reads("claude"), "Read the new service": reads("codex") },
  { "Plan the move": reads("claude") },
  { "Write the connection": changes("codex") },
  { "Run the connection tests": runs("npm test -- connection") },
  { "Move the card payments": changes("codex") },
  { "Run the card tests": runs("npm test -- cards") },
  { "Move the refunds": changes("codex") },
  { "Run the refund tests": runs("npm test -- refunds") },
  { "Move the receipts": changes("claude") },
  { "Run the receipt tests": runs("npm test -- receipts") },
  { "Move the monthly reports": changes("claude") },
  { "Run the report tests": runs("npm test -- reports") },
  { "Look at the money paths": judges("claude"), "Look at the old fields": judges("codex") },
  { "Clean up the old code": changes("codex") },
  {
    "Run all the tests": runs("npm test"),
    "Check the types": runs("npm run typecheck"),
    "Check the style": runs("npm run lint"),
  },
  { "Decide what happens": { kind: "question" } },
];

const idOf = (name: string) => name.toLowerCase().replaceAll(" ", "_");

function stepOf(name: string, drawn: Drawn, after: readonly string[]): Step {
  const every = { id: idOf(name), name, after };
  if (drawn.kind === "check") return { ...every, ...drawn };
  if (drawn.kind === "question") {
    const answers = [
      { say: "Keep the move", then: "continue" as const },
      { say: "Give it up", then: "end" as const },
    ];
    return { ...every, ...drawn, question: "Keep the move to the new service?", answers };
  }
  const told = { ...every, brief: `${name}, and nothing else.`, gives: "what was done" };
  return drawn.kind === "review" ? { ...told, ...drawn, files: "reads" } : { ...told, ...drawn };
}

const steps = rows.flatMap((row, at) => {
  const before = Object.keys(rows[at - 1] ?? {}).map(idOf);
  return Object.entries(row).map(([name, drawn]) => stepOf(name, drawn, before));
});

const workflow: Workflow = {
  format: "combraton.workflow/1",
  name: "Move the shop to the new payment service",
  summary:
    "Two agents read and plan. Then payments, refunds, receipts and reports move one after the other, and a command tests each. Two reviews look at it, all tests run again, and you decide.",
  useWhen: "A shop changes its payment service.",
  blanks: [],
  steps,
  loops: [
    { from: "run_the_refund_tests", backTo: "move_the_refunds", max: 2 },
    { from: "look_at_the_money_paths", backTo: "move_the_card_payments", max: 1 },
  ],
};

const goal = "Move the shop to the new payment service, and lose no payment.";

const finished = runAt("Finished. You chose “Keep the move”.", [], {
  runId: "run-2",
  state: "done",
  endedAt: minute(42),
  workflow,
  loops: workflow.loops.map(({ from, backTo, max }) => ({
    from,
    backTo,
    round: 1,
    rounds: max + 1,
  })),
  steps: steps.map((one, at) =>
    step(one.id, "done", {
      line: one.kind === "check" ? "The command passed." : `Did it: ${one.name}`,
      proved: one.kind === "check",
      chatId: "agent" in one ? `chat-${one.id}` : null,
      startedAt: minute(at * 2),
      endedAt: minute(at * 2 + 1),
    }),
  ),
});

const answers = {
  toSchedule: ({ times }) =>
    Promise.resolve({
      agree: {
        ...agreed,
        goal,
        commands: [
          { stepId: null, command: "npm ci" },
          ...steps.flatMap((one) =>
            one.kind === "check" ? [{ stepId: one.id, command: one.command }] : [],
          ),
        ],
      },
      zone: "Asia/Kolkata",
      nextAt: nextStart(times),
      since: null,
    }),
  saveSchedule: () => Promise.resolve({}),
} satisfies Answers;

// One step goes, one is new and one has another command, so there are twenty again.
const other: Workflow = {
  ...workflow,
  steps: [
    ...steps
      .filter(({ id }) => id !== "look_at_the_old_fields")
      .map((one) => ({ ...one, after: one.after.filter((id) => id !== "look_at_the_old_fields") }))
      .map((one) =>
        one.kind === "check" && one.id === "run_the_card_tests"
          ? { ...one, command: "npm test -- cards refunds" }
          : one,
      ),
    stepOf("Write down the rules", reads("codex"), ["read_the_payment_code"]),
  ],
};
const change = pressFor(workflow, other);
const proposal = withProposal(
  "twenty-proposed",
  proposalWith(change, {
    before: workflow,
    after: other,
    changes: change.changes,
    asked: "One review is enough, and somebody should write down the rules.",
    why: "The card tests run the refunds too, because both share the connection.",
  }),
  { workflow, goal },
);

/** The examples with as many steps as a drawing can have. */
export const twenty: Lane = {
  works: [
    work("twenty-steps", { workflow, goal }),
    work("twenty-done", { workflow, goal, runs: [finished] }),
    work("twenty-copy", {
      workflow: { ...workflow, name: `Copy of ${workflow.name}` },
      goal: "Move the bookings to the new payment service.",
      origin: { kind: "person", copyOf: "twenty-done" },
    }),
    proposal.work,
  ],
  pages: {},
  answers: {
    "twenty-done": answers,
    "twenty-proposed": { showProposal: () => Promise.resolve(proposal.proposal) },
  },
};
