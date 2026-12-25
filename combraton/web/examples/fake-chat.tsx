// oxlint-disable effecttsgo/global-date -- Plain dates with no Effect runtime.
// The chats of the examples. The app shows its own; these stand in for it.
import { Fragment } from "react";

import {
  type ChatProblem,
  type ChatShow,
  LinesFound,
  type RoundBegins,
  RoundDivider,
} from "../src/index.ts";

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

interface Line {
  readonly kind: "person" | "agent" | "command" | "problem";
  readonly text: string;
  /** What a command printed. */
  readonly output?: string | null;
  readonly begins?: RoundBegins;
}

const firstRound: readonly Line[] = [
  { kind: "person", text: "Build it to the approved plan." },
  { kind: "agent", text: "I will add a queue with one row per parcel and event." },
  { kind: "command", text: "Edited src/notify/queue.ts", output: "+ export const queue = []" },
  { kind: "command", text: "Ran npm test -- queue", output: "Tests  12 passed (12)" },
];

const nextRound: readonly Line[] = [
  {
    kind: "person",
    text: "Your work was sent back. The files are as you left them.",
    begins: {
      round: 2,
      reasons: [
        {
          by: "review",
          name: "Review the change",
          why: "the expiry message still sends directly",
        },
      ],
    },
  },
  { kind: "agent", text: "The review is right: expiry.ts calls the provider itself." },
];

/** The lines of a short chat. */
export const linesOf = (chatId: string): readonly Line[] => [
  ...firstRound,
  ...(chatId === "second-round-chat-build" ? nextRound : []),
  ...(problemsOfChat[chatId] ?? []).map(({ subject, output }) => ({
    kind: "problem" as const,
    text: subject,
    output,
  })),
];

/** Which of them each filter keeps. */
export const kindsOf: Readonly<Record<ChatShow, readonly Line["kind"][]>> = {
  everything: ["person", "agent", "command", "problem"],
  problems: ["problem"],
  messages: ["person", "agent"],
};

const has = (text: string | null | undefined, query: string) =>
  text?.toLowerCase().includes(query.toLowerCase()) ?? false;

function Marked({ text, query }: { readonly text: string; readonly query: string }) {
  const at = query === "" ? -1 : text.toLowerCase().indexOf(query.toLowerCase());
  if (at < 0) return text;
  const end = at + query.length;
  return (
    <>
      {text.slice(0, at)}
      <mark className="bg-warning/40 text-foreground">{text.slice(at, end)}</mark>
      <Marked text={text.slice(end)} query={query} />
    </>
  );
}

/** One line of a short chat. */
export function ChatLine({ line, query }: { readonly line: Line; readonly query: string }) {
  const { kind, text, output } = line;
  const words = <Marked text={text} query={query} />;
  if (kind === "person") {
    return <p className="self-end rounded-lg bg-secondary px-3 py-2">{words}</p>;
  }
  if (kind === "agent") return <p>{words}</p>;
  return (
    <details open={kind === "problem" || (query !== "" && has(output, query))}>
      <summary className={kind === "problem" ? "text-error-foreground" : "text-muted-foreground"}>
        {words}
      </summary>
      <pre className="ps-4 pt-1 font-mono text-xs whitespace-pre-wrap text-muted-foreground">
        <Marked text={output ?? ""} query={query} />
      </pre>
    </details>
  );
}

/** A short chat, of which it shows what is asked for, as the app does with its own. */
export function FakeChat({
  chatId,
  show,
  query = "",
  readOnly = false,
}: {
  readonly chatId: string;
  readonly show: ChatShow;
  readonly query?: string;
  readonly readOnly?: boolean;
}) {
  const words = query.trim();
  const lines = linesOf(chatId).filter(
    ({ kind, text, output }) =>
      kindsOf[show].includes(kind) && (words === "" || has(text, words) || has(output, words)),
  );
  const whole = !partlyLoaded.has(chatId);
  return (
    <>
      <LinesFound show={show} query={words} count={lines.length} whole={whole} />
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto p-4 text-sm">
        {whole ? null : (
          <button type="button" className="self-center text-xs text-muted-foreground">
            Load earlier turns
          </button>
        )}
        {lines.map((line) => (
          <Fragment key={line.text}>
            {line.begins ? <RoundDivider {...line.begins} /> : null}
            <ChatLine line={line} query={words} />
          </Fragment>
        ))}
      </div>
      {readOnly ? null : (
        <p className="m-3 shrink-0 rounded-lg border border-input px-3 py-2 text-sm text-muted-foreground">
          The app shows its own chat here ({chatId}).
        </p>
      )}
    </>
  );
}
