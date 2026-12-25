// oxlint-disable effecttsgo/global-date -- Plain examples with no Effect runtime.
// Stands in for the app's list of the log: the lines of the short example chats and of the run.
import { LinesFound, type LogProps, LogRow, Who } from "../src/index.ts";
import { ChatLine, kindsOf, linesOf } from "./fake-chat.tsx";

const filters = { everything: null, problems: "wrong", messages: "said" } as const;

/** All lines at once, a few seconds after each other. The app's own list loads them one by one. */
export function FakeRunLines({ chats, lines, show, query, lane, children }: LogProps) {
  const has = (text: string) => text.toLowerCase().includes(query.trim().toLowerCase());
  const said = chats.flatMap(({ stepId, chatId, from }) =>
    linesOf(chatId)
      .filter(({ kind, text }) => kindsOf[show].includes(kind) && has(text))
      .map((line, index) => {
        const at = new Date(Date.parse(from) + (index + 1) * 12_000).toISOString();
        const node = (
          <LogRow at={at} who={<Who stepId={stepId} />} wrong={line.kind === "problem"}>
            <ChatLine line={line} query={query} />
          </LogRow>
        );
        return { key: `${chatId} ${line.text}`, at, node };
      }),
  );
  const own = lines.filter(
    ({ is, words }) => (filters[show] === null || is === filters[show]) && has(words),
  );
  const all = [...said, ...own].toSorted((a, b) => a.at.localeCompare(b.at));
  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <div className={lane}>
        <LinesFound show={show} query={query} count={all.length} whole of="this run" />
        {all.map(({ key, node }) => (
          <div key={key}>{node}</div>
        ))}
        {children}
      </div>
    </div>
  );
}
