import { useHost, type WorkPlace } from "../host.ts";
import { Badge, Button, ViewSwitch } from "../parts/index.ts";
import { WholeName } from "../parts/whole-name.tsx";
import { shownRows } from "../sidebar/rows.ts";
import { useAllWork } from "../use-all-work.ts";
import { chatToShow, openRequests, shownRun } from "./reading.ts";
import type { WorkScreenProps } from "./work-screen-props.ts";

/** The top bar of a piece of work: where we are, the switch to the chat, and what needs you. */
export function WorkHeader({ work, place, onPlace, plainChat }: WorkScreenProps) {
  const { PageHeader, projectName, openChat } = useHost();
  const chatId = chatToShow(work, place);
  return (
    <PageHeader>
      {/* So wide that a name of ordinary length can be read. Otherwise the links go below. */}
      <div className="flex min-w-0 flex-1 basis-80 items-center gap-2 text-sm font-medium">
        <span className="shrink-0 text-muted-foreground max-lg:hidden">
          {projectName(work.projectId)}
        </span>
        <span aria-hidden className="text-icon-muted max-lg:hidden">
          /
        </span>
        <WholeName name={work.title}>
          <h1 className="min-w-0 truncate">{work.title}</h1>
        </WholeName>
        <ViewSwitch
          view="drawing"
          noChat={chatId === null ? "No agent has a chat here yet." : undefined}
          onChange={() => {
            if (chatId !== null) openChat(chatId);
          }}
          onAgain={() => onPlace({ runId: place.runId })}
        />
      </div>
      <WorkLinks {...{ work, place, onPlace, plainChat }} />
    </PageHeader>
  );
}

type LinkProps = Pick<WorkScreenProps, "work" | "place" | "onPlace" | "plainChat">;

function WorkLinks({ work, place, onPlace, plainChat }: LinkProps) {
  const { openProject } = useHost();
  // This work's own view is the newest; the other work is counted from the list of all work.
  const others = shownRows(useAllWork().state).filter((row) => row.workId !== work.workId);
  const waiting = others.reduce((count, row) => count + row.requests, openRequests(work));
  const { runId } = place;
  // Pressing the button of the page on screen goes back to the drawing.
  const linkTo = (page: WorkPlace["page"]) => ({
    look: "quiet" as const,
    size: "small" as const,
    "aria-pressed": place.page === page,
    onClick: () => onPlace({ runId, page: place.page === page ? "drawing" : page }),
  });
  return (
    <nav
      aria-label="This work and its project"
      className="-ms-2.5 flex min-w-0 items-center gap-1 overflow-x-auto"
    >
      {waiting > 0 || place.page === "needsYou" ? (
        <Button {...linkTo("needsYou")}>
          Needs you
          {waiting > 0 ? <Badge look="needsYou">{waiting}</Badge> : null}
        </Button>
      ) : null}
      {plainChat === null && work.runs.length > 0 ? (
        <Button {...linkTo("steps")}>All steps</Button>
      ) : null}
      {work.runs.length > 1 ? <Button {...linkTo("compare")}>Compare</Button> : null}
      {shownRun(work, runId)?.endedAt ? <Button {...linkTo("receipt")}>Receipt</Button> : null}
      <Button look="quiet" size="small" onClick={() => openProject(work.projectId, "memory")}>
        Memory
      </Button>
      <Button look="quiet" size="small" onClick={() => openProject(work.projectId, "templates")}>
        Templates
      </Button>
    </nav>
  );
}
