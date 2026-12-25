// What the fake server tells of a run besides the lines of its chats, read off its steps.
import type { RunLog, RunLogEvent, RunView } from "@combraton/drawing/views";

const askedIn = (run: RunView, stepId: string): string | null => {
  const step = run.workflow.steps.find(({ id }) => id === stepId);
  return step?.kind === "question" ? step.question : null;
};

function eventsOf(run: RunView, step: RunView["steps"][number]): readonly RunLogEvent[] {
  const { stepId, round, state, line } = step;
  const kind = run.workflow.steps.find(({ id }) => id === stepId)?.kind;
  const question = askedIn(run, stepId);
  if (question !== null) {
    const asked = { type: "asked", stepId, text: question } as const;
    const text = line.replace(/^You chose "?(.+?)"?\.$/, "$1");
    return state === "done" ? [asked, { type: "answered", stepId, text }] : [asked];
  }
  if (kind !== "check" || (state !== "done" && state !== "failed")) return [];
  const failed = state === "failed";
  return [
    {
      type: "check",
      stepId,
      round,
      command: "npm test -- notify",
      exitCode: failed ? 1 : 0,
      line,
      milliseconds: 41_000,
      output: failed ? "1 failed, 37 passed (38)" : "38 passed (38)",
      missing: 0,
      cutOff: false,
    },
  ];
}

/** The log of a run of the examples. */
export function runLogOf(run: RunView): RunLog {
  const ran = run.steps.filter(({ startedAt }) => startedAt !== null);
  const chats = ran.flatMap(({ stepId, chatId, startedAt, endedAt }) =>
    chatId === null ? [] : [{ stepId, chatId, from: startedAt ?? "", to: endedAt }],
  );
  const ofSteps = ran.flatMap((step) =>
    eventsOf(run, step).map((event) => ({ at: step.endedAt ?? step.startedAt ?? "", event })),
  );
  const byItself = (run.allowedByItself ?? []).flatMap(({ stepId, command, folder, at }) =>
    at.map((one) => ({
      at: one,
      event: { type: "allowedByItself", stepId, command, folder } as const,
    })),
  );
  const lines = [...ofSteps, ...byItself].toSorted((a, b) => a.at.localeCompare(b.at));
  return { chats, lines: lines.map((line, index) => ({ number: index + 1, ...line })) };
}
