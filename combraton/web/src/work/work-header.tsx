import { useHost, type WorkPlace } from "../host.ts";
import { Button, ViewSwitch } from "../parts/index.ts";
import { nameWidth, WholeName } from "../parts/whole-name.tsx";
import { PageLinks } from "./page-links.tsx";
import { chatToShow, shownRun } from "./reading.ts";
import type { WorkScreenProps } from "./work-screen-props.ts";

/** The top bar of a piece of work: where we are, the switch to the chat, and what needs you. */
export function WorkHeader({ work, place, onPlace, plainChat }: WorkScreenProps) {
  const { PageHeader, projectName, openChat } = useHost();
  const chatId = chatToShow(work, place);
  return (
    <PageHeader>
      {/* So wide that a name of ordinary length can be read. Otherwise the links go below. */}
      <div className="flex min-w-0 flex-1 basis-80 items-center text-sm">
        <span className="shrink-0 text-muted-foreground max-lg:hidden">
          {projectName(work.projectId)}
        </span>
        <span aria-hidden className="mx-2.25 text-line-strong max-lg:hidden">
          /
        </span>
        <WholeName name={work.title}>
          <h1 className={`me-4.5 min-w-0 truncate font-bold ${nameWidth}`}>{work.title}</h1>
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
  const { runId } = place;
  // Pressing the button of the page on screen goes back to the drawing.
  const goTo = (page: WorkPlace["page"], of = runId) =>
    onPlace({ runId: of, page: place.page === page ? "drawing" : page });
  const linkTo = (page: WorkPlace["page"]) => ({
    look: "quiet" as const,
    size: "small" as const,
    "aria-pressed": place.page === page,
    onClick: () => goTo(page),
  });
  return (
    <PageLinks
      label="This work and its project"
      projectId={plainChat?.inProject === false ? null : work.projectId}
      needsYou={place.page === "needsYou"}
      onNeedsYou={() => goTo("needsYou")}
    >
      {plainChat === null && work.runs.length > 0 ? (
        // The log stays that of this run, also when a new path begins in another window.
        <Button {...linkTo("steps")} onClick={() => goTo("steps", shownRun(work, runId)?.runId)}>
          All steps
        </Button>
      ) : null}
      {work.runs.length > 1 ? <Button {...linkTo("compare")}>Compare</Button> : null}
      {shownRun(work, runId)?.endedAt ? <Button {...linkTo("receipt")}>Receipt</Button> : null}
    </PageLinks>
  );
}
