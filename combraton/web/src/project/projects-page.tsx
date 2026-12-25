// All projects in one table: what needs the person, what happened last, and where agents work.
import { listed } from "@combraton/drawing";
import { FolderIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Count } from "../bars/count.tsx";
import { Button } from "../parts/button.tsx";
import { PageColumn, PageGround, PageTop } from "../parts/page.tsx";
import { StateDot } from "../parts/state-word.tsx";
import { useNow } from "../parts/use-now.ts";
import { WholeName } from "../parts/whole-name.tsx";
import { timeWords } from "../sidebar/time-words.ts";
import { ProjectFrame } from "./project-frame.tsx";
import { needsWords, type OneProject, type ProjectLine, projectLines } from "./project-lines.ts";

const columns = ["Project", "Needs you", "Latest work", "Agents", "Last activity"] as const;

// In a narrow window each line is a card, and what stands above a column there stands in it. The
// roles are written out, because a table that is not laid out as one is none for a screen reader.
const cell =
  "flex min-w-0 flex-col text-sm @xs/page:flex-row @xs/page:gap-3 @3xl/page:table-cell @3xl/page:border-b @3xl/page:px-3.5 @3xl/page:py-3 @3xl/page:align-top";

function Cell({
  label,
  children,
}: {
  readonly label: (typeof columns)[number];
  readonly children: ReactNode;
}) {
  return (
    <td role="cell" className={cell}>
      {/* A screen reader says the heading of the column. */}
      <span
        aria-hidden
        className="w-24 shrink-0 text-[0.8125rem] text-muted-foreground @3xl/page:hidden"
      >
        {label}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </td>
  );
}

const quiet = "text-muted-foreground";

function Agents({ working }: Pick<ProjectLine, "working">) {
  if (working === null) return <span className={quiet}>Not connected</span>;
  if (working === 0) return <span className={quiet}>Idle</span>;
  return (
    <span className="inline-flex items-center gap-1.75 whitespace-nowrap">
      <StateDot tone="working" />
      {working} working
    </span>
  );
}

function Name({ line, onOpen }: { readonly line: ProjectLine; readonly onOpen: () => void }) {
  const { name, folder, computer } = line;
  return (
    <th
      scope="row"
      role="rowheader"
      className="block min-w-0 text-start font-normal @3xl/page:table-cell @3xl/page:border-b @3xl/page:px-3.5 @3xl/page:py-3 @3xl/page:align-top"
    >
      <button
        type="button"
        onClick={onOpen}
        className="line-clamp-3 cursor-pointer rounded-sm text-start text-[0.9375rem] font-semibold wrap-anywhere underline decoration-line-loud underline-offset-3 outline-none hover:decoration-current focus-visible:ring-2 focus-visible:ring-ring"
      >
        {name}
      </button>
      <WholeName name={folder}>
        <code className="mt-0.5 line-clamp-3 font-mono text-xs wrap-anywhere text-muted-foreground">
          {folder}
        </code>
      </WholeName>
      {computer === null ? null : (
        <span className="mt-0.5 block text-xs wrap-anywhere text-muted-foreground">
          <span className="sr-only">On the computer </span>
          {computer}
        </span>
      )}
    </th>
  );
}

function Line({
  line,
  now,
  onOpen,
}: {
  readonly line: ProjectLine;
  readonly now: number;
  readonly onOpen: () => void;
}) {
  const { needs, ask, latest, working, at, connected } = line;
  return (
    <tr
      role="row"
      className={`flex flex-col gap-1.5 rounded-2xl border bg-card px-4 py-3.5 @3xl/page:table-row @3xl/page:shadow-none @3xl/page:last:*:border-b-0 ${needs > 0 ? "overflow-hidden shadow-[inset_3px_0_var(--color-warning)] @3xl/page:*:first:shadow-[inset_3px_0_var(--color-warning)]" : "shadow-card"} ${connected ? "" : "text-muted-foreground"}`}
    >
      <Name line={line} onOpen={onOpen} />
      <Cell label="Needs you">
        {needs === 0 ? (
          <span className={quiet}>No</span>
        ) : (
          <span className="flex items-start gap-2">
            <Count value={needs} />
            <span className="line-clamp-4 min-w-0 text-[0.8125rem] wrap-anywhere">{ask}</span>
          </span>
        )}
      </Cell>
      <Cell label="Latest work">
        <span className={`line-clamp-3 wrap-anywhere ${latest ? "" : quiet}`}>
          {latest?.title ?? "Nothing yet"}
        </span>
      </Cell>
      <Cell label="Agents">
        <Agents working={working} />
      </Cell>
      <Cell label="Last activity">
        {at === null ? <span className={quiet}>None</span> : timeWords(at, now)}
      </Cell>
    </tr>
  );
}

function Table({
  lines,
  onOpen,
}: {
  readonly lines: readonly ProjectLine[];
  readonly onOpen: (key: string) => void;
}) {
  const now = useNow(true, 30_000);
  return (
    <table
      role="table"
      aria-label="All projects"
      className="block w-full @3xl/page:table @3xl/page:table-fixed @3xl/page:border-separate @3xl/page:border-spacing-0 @3xl/page:overflow-hidden @3xl/page:rounded-2xl @3xl/page:border @3xl/page:bg-card @3xl/page:shadow-card"
    >
      <thead role="rowgroup" className="sr-only @3xl/page:not-sr-only @3xl/page:table-header-group">
        <tr role="row">
          {columns.map((name) => (
            <th
              key={name}
              role="columnheader"
              scope="col"
              className="border-b bg-background px-3.5 py-2.5 text-start text-[0.78125rem] font-semibold text-muted-foreground first:w-[21%] nth-2:w-[29%] nth-4:w-[13.5%] last:w-[12%]"
            >
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody
        role="rowgroup"
        className="flex flex-col gap-3 @3xl/page:table-row-group [&>tr]:@3xl/page:rounded-none [&>tr]:@3xl/page:border-0"
      >
        {lines.map((line) => (
          <Line key={line.key} line={line} now={now} onOpen={() => onOpen(line.key)} />
        ))}
      </tbody>
    </table>
  );
}

// What an empty page says, or which computers may have more. Nobody knows what is on one that is off.
function Rest({ isEmpty, away }: { readonly isEmpty: boolean; readonly away: readonly string[] }) {
  if (!isEmpty && away.length === 0) return null;
  const isOne = away.length === 1;
  return (
    <div
      className={`flex flex-col gap-1 text-sm ${isEmpty ? "items-center rounded-2xl border-[1.5px] border-dashed border-line-strong px-5 py-7 text-center" : ""}`}
    >
      <b className={`wrap-anywhere ${isEmpty ? "" : "font-medium"}`}>
        {away.length === 0
          ? "There is no project yet"
          : `${listed(away)} ${isOne ? "is" : "are"} not connected.`}
      </b>
      <p className="text-muted-foreground">
        {away.length === 0
          ? "Open the folder your code is in, and it stands here."
          : isOne
            ? "Its projects show here when it is back."
            : "Their projects show here when they are back."}
      </p>
    </div>
  );
}

/** The page of all projects, on every computer that the app knows. */
export function ProjectsPage({
  projects,
  away,
  isHere,
  onOpen,
  onOpenFolder,
}: {
  readonly projects: readonly OneProject[];
  /** The names of the computers that could not be asked, and of which no project stands here. */
  readonly away: readonly string[];
  /** `false` until the app knows which projects there are. */
  readonly isHere: boolean;
  /** Goes to the page of the project with this key. */
  readonly onOpen: (key: string) => void;
  readonly onOpenFolder: () => void;
}) {
  const lines = projectLines(projects);
  return (
    <ProjectFrame projectId={null} name="All projects">
      {() => (
        <PageGround>
          <PageColumn>
            <PageTop title="All projects" sentence={isHere ? needsWords(lines, away) : "Loading…"}>
              <Button onClick={onOpenFolder}>
                <FolderIcon aria-hidden />
                Open a folder
              </Button>
            </PageTop>
            {lines.length > 0 ? <Table lines={lines} onOpen={onOpen} /> : null}
            {isHere ? <Rest isEmpty={lines.length === 0} away={away} /> : null}
          </PageColumn>
        </PageGround>
      )}
    </ProjectFrame>
  );
}
