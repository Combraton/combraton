// The lines of the chat about a whole workflow: the person's words, the answers, and what the run did.
import { agentNames, keysHidden } from "@combraton/drawing";
import type { RunView } from "@combraton/drawing/views";
import { type ReactNode, use } from "react";

import { startedWords, TakenOver } from "../again/started-from.tsx";
import { useHost } from "../host.ts";
import { AgentMark } from "../parts/agent-mark.tsx";
import { useNow } from "../parts/use-now.ts";
import { isOver } from "../receipt/words.ts";
import type { AskLine } from "./ask-chat.ts";
import { lookedWords } from "./looked-words.ts";
import { StepsContext } from "./step-names.tsx";
import { timeOf } from "./time.ts";

const small = "text-[0.8125rem] leading-4.5 text-muted-foreground";

/** The person's own words, at the right. `children` is what there is to say about them. */
export function PersonWords({
  text,
  children,
}: {
  readonly text: string;
  readonly children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-end gap-1.25">
      <span className="sr-only">You wrote:</span>
      <p className="max-w-100 rounded-2xl bg-secondary px-3.5 py-2.25 text-sm leading-5.25 wrap-anywhere whitespace-pre-wrap">
        {keysHidden(text)}
      </p>
      {children}
    </div>
  );
}

type AgentLine = Extract<AskLine, { who: "agent" }>;

function Answer({
  line,
  isFirst,
  now,
}: {
  readonly line: AgentLine;
  readonly isFirst: boolean;
  readonly now: number;
}) {
  const { AgentText } = useHost();
  const { cards, names } = use(StepsContext);
  const { agent, at, text, lookedAt } = line;
  const looked = lookedWords(
    lookedAt,
    (stepId) => cards.find(({ step }) => step.id === stepId)?.step.name,
  );
  return (
    <div className="flex min-w-0 flex-col gap-2.25">
      {isFirst ? (
        <p className="flex flex-wrap items-center gap-x-1.75 text-xs text-muted-foreground">
          <AgentMark agent={agent} named />
          <span className="text-[0.8125rem] font-semibold text-foreground">
            {agentNames[agent]}
          </span>
          <span>answers for the whole workflow, {timeOf(at, now)}</span>
        </p>
      ) : null}
      {/* Names stand in small boxes, so the lines need a little more room between them. */}
      <div className="min-w-0 [&_.chat-markdown]:leading-6">
        <AgentText text={keysHidden(text)} names={names} />
      </div>
      {looked === null ? null : <p className={small}>{looked}</p>}
    </div>
  );
}

/** Something that the run did, with its time, between the lines of the chat. */
export interface RunLine {
  readonly key: string;
  readonly at: string;
  readonly said: string;
  /** What belongs to it, under the line. */
  readonly below?: ReactNode;
}

/** When the run on screen began, and how it ended. */
export function runLinesOf(run: RunView | null): readonly RunLine[] {
  if (run === null) return [];
  const begun = {
    key: "run-begun",
    at: run.startedAt,
    said: startedWords(run) ?? "The run began.",
    below: <TakenOver run={run} />,
  };
  if (run.endedAt === null || !isOver(run)) return [begun];
  // The last step can also have failed, and then nothing was left out.
  const isCut = run.steps.some(({ state }) => state === "waiting");
  const ended = isCut ? "The run ended before its last step." : "The run ended.";
  const said = run.state === "done" ? "The run finished." : ended;
  return [begun, { key: "run-over", at: run.endedAt, said }];
}

/** What an agent proposed, where it did it. It stands above all lines when it is older than they are. */
export interface ProposedLine {
  readonly key: string;
  readonly at: string;
  readonly box: ReactNode;
}

type Line = AskLine | RunLine | ProposedLine;

// The lines of the chat keep their order, because words that wait are older than the answer before them.
function inOrder(
  lines: readonly AskLine[],
  others: readonly (RunLine | ProposedLine)[],
): readonly Line[] {
  const all: Line[] = [...lines];
  for (const one of others) {
    const next = all.findIndex(({ at }) => Date.parse(at) > Date.parse(one.at));
    all.splice(next === -1 ? all.length : next, 0, one);
  }
  return all;
}

const answersOf = (line: Line | undefined) =>
  line !== undefined && "who" in line && line.who === "agent" ? line.answers : undefined;

function OneLine({
  line,
  isFirst,
  now,
  newest,
}: {
  readonly line: Line;
  readonly now: number;
  /** The first line of an answer says whose it is. */
  readonly isFirst: boolean;
  readonly newest: ReactNode;
}) {
  if ("box" in line) return line.box;
  if (!("who" in line)) {
    return (
      <>
        <p className={small}>
          <time dateTime={line.at} className="me-1.75">
            {timeOf(line.at, now)}
          </time>
          {line.said}
        </p>
        {line.below}
      </>
    );
  }
  if (line.who === "agent") return <Answer {...{ line, isFirst, now }} />;
  if (line.who === "stopped") return <p className={small}>The answer was stopped.</p>;
  if (line.who === "problem") {
    return (
      <p className="rounded-lg border border-error/40 bg-error-surface px-3 py-2 text-sm wrap-anywhere">
        {keysHidden(line.text)}
      </p>
    );
  }
  return (
    <PersonWords text={line.text}>
      {line.isWaiting ? (
        <p className={small}>It answers this when the answer before it is done.</p>
      ) : null}
      {newest}
    </PersonWords>
  );
}

/** The lines, the oldest first. `renderNewest` is for under the last words of the person, sent at that time. */
export function AskLines({
  lines,
  ofRun,
  proposed,
  renderNewest,
}: {
  readonly lines: readonly AskLine[];
  readonly ofRun: readonly RunLine[];
  readonly proposed: readonly ProposedLine[];
  readonly renderNewest: (at: string) => ReactNode;
}) {
  // Only for the day, which can change while the page is open.
  const now = useNow(true, 60_000);
  const all = inOrder(lines, [...ofRun, ...proposed]);
  // An answer goes on behind the box that came in the middle of it.
  const others = all.filter((line) => !("box" in line));
  const last = lines.findLast(({ who }) => who === "person");
  return all.map((line) => {
    const at = others.indexOf(line);
    return (
      <OneLine
        key={line.key}
        {...{ line, now }}
        isFirst={at === 0 || answersOf(others[at - 1]) !== answersOf(line)}
        newest={line === last ? renderNewest(line.at) : null}
      />
    );
  });
}
