// oxlint-disable effecttsgo/global-date -- Plain dates with no Effect runtime.
// The chats of the examples. The app shows its own; these stand in for it.
import type { ChatProblem, ChatShow } from "../src/index.ts";

const testsFailed: ChatProblem = {
  kind: "command",
  subject: "npm test -- notify",
  exitCode: 1,
  output: [
    "× does not send twice when the worker restarts mid send",
    "  expected 1 text message, got 2",
    "  at test/notify/queue.test.ts:88",
    "Tests  1 failed, 37 passed (38)",
  ].join("\n"),
  resetsAt: null,
};

/** What went wrong in the chats of the examples, by their id. */
export const problemsOfChat: Readonly<Record<string, readonly ChatProblem[]>> = {
  "failed-chat-build": [testsFailed],
  "agent-failed-chat-build": [testsFailed],
  "limit-reached-chat-build": [
    {
      kind: "told",
      subject: "You have reached your usage limit.",
      exitCode: null,
      output: null,
      // Three hours from now, so that the example always has a time that is still ahead.
      resetsAt: new Date(Date.now() + 3 * 3_600_000).toISOString(),
    },
  ],
};

/** The chats of the examples of which only the newest part is loaded. */
export const partlyLoaded: ReadonlySet<string> = new Set(["long-chat"]);

/** A chat of two lines, with what went wrong in it. */
export function FakeChat({
  chatId,
  show,
  readOnly = false,
}: {
  readonly chatId: string;
  readonly show: ChatShow;
  readonly readOnly?: boolean;
}) {
  const problems = problemsOfChat[chatId] ?? [];
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto p-4 text-sm">
      {partlyLoaded.has(chatId) ? (
        <button type="button" className="self-center text-xs text-muted-foreground">
          Load earlier turns
        </button>
      ) : null}
      {show === "problems" ? null : (
        <>
          <p className="self-end rounded-lg bg-secondary px-3 py-2">
            Build it to the approved plan.
          </p>
          <p>I will add a queue with one row per parcel and event.</p>
        </>
      )}
      {show === "messages"
        ? null
        : problems.map(({ subject, output }) => (
            <div key={subject} className="rounded-lg border px-3 py-2">
              <p>{subject}</p>
              <pre className="font-mono text-xs whitespace-pre-wrap text-muted-foreground">
                {output}
              </pre>
            </div>
          ))}
      {show === "everything" && !readOnly ? (
        <p className="mt-auto rounded-lg border px-3 py-2 text-muted-foreground">
          The app shows its own chat here ({chatId}).
        </p>
      ) : null}
    </div>
  );
}
