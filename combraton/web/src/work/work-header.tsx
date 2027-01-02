import type { ReactNode } from "react";

import { useHost, type WorkPlace } from "../host.ts";
import { usePageKeys } from "../keys/page-keys.tsx";
import { Button, ViewSwitch } from "../parts/index.ts";
import { nameWidth, WholeName } from "../parts/whole-name.tsx";
import { PageLinks } from "./page-links.tsx";
import { ProjectLink } from "./project-link.tsx";
import { isWorkflowPage, shownRun } from "./reading.ts";
import type { WorkScreenProps } from "./work-screen-props.ts";

interface HeaderProps extends WorkScreenProps {
  /** In a small window the links are behind "More", with this `note` of the app. */
  readonly folded: { readonly note: ReactNode } | null;
}

/** The top bar of a piece of work: where we are, the switch to the chat, and what needs you. */
export function WorkHeader(props: HeaderProps) {
  const { work, place, onPlace } = props;
  const { PageHeader } = useHost();
  const page = pageName(props);
  const project = <Project {...props} />;
  return (
    <PageHeader>
      {/* So wide that a name of ordinary length can be read. Otherwise the links go below. */}
      <div className="flex min-w-0 flex-1 basis-80 items-center text-sm">
        {page === null ? (
          <>
            {project}
            <WholeName name={work.title}>
              <h1 className={`me-4.5 min-w-0 truncate font-bold ${nameWidth}`}>{work.title}</h1>
            </WholeName>
            <Views {...props} />
          </>
        ) : (
          <nav aria-label="Where you are" className="flex min-h-8.5 min-w-0 items-center">
            {project}
            <WholeName name={work.title}>
              <button
                type="button"
                onClick={() => onPlace({ runId: place.runId })}
                className={`min-w-0 cursor-pointer truncate rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring ${nameWidth}`}
              >
                {work.title}
              </button>
            </WholeName>
            <span aria-hidden className={between}>
              /
            </span>
            <h1 className="shrink-0 font-bold">{page}</h1>
          </nav>
        )}
      </div>
      <WorkLinks {...props} />
    </PageHeader>
  );
}

const between = "mx-2.25 text-line-strong";

// Only where the name of the work keeps its room. A chat without a project has no page to lead to.
function Project({ work, plainChat }: Pick<WorkScreenProps, "work" | "plainChat">) {
  const { projectName } = useHost();
  const { projectId } = work;
  return (
    <>
      {plainChat?.inProject === false ? (
        <span className="shrink-0 text-muted-foreground @max-3xl:hidden">
          {projectName(projectId)}
        </span>
      ) : (
        <ProjectLink projectId={projectId} className="max-w-64 shrink-0 @max-3xl:hidden" />
      )}
      <span aria-hidden className={`${between} @max-3xl:hidden`}>
        /
      </span>
    </>
  );
}

// The pages that stand behind the drawing. They have their own name, and no switch.
function pageName({ work, place }: Pick<WorkScreenProps, "work" | "place">): string | null {
  if (place.page === "compare") return "Compare";
  return place.page === "receipt" && shownRun(work, place.runId) !== null ? "Receipt" : null;
}

// The switch between the drawing and the whole workflow without it. It never leads to the chat of one
// step: only a normal chat has a chat of its own here.
function Views({ work, place, onPlace, plainChat }: WorkScreenProps) {
  const { openChat } = useHost();
  const { runId } = place;
  const isChat = isWorkflowPage(work, place);
  const go = (view: "chat" | "drawing") => {
    if (view === "drawing") onPlace({ runId });
    else if (plainChat !== null) openChat(plainChat.chatId);
    else onPlace({ page: "workflow", runId, whole: "chat" });
  };
  usePageKeys("workflowPageOpen", {
    "navigation.chatOrDrawing": () => go(isChat ? "drawing" : "chat"),
  });
  return (
    <ViewSwitch
      view={isChat ? "chat" : "drawing"}
      onChange={go}
      onAgain={isChat ? undefined : () => go("drawing")}
    />
  );
}

type LinkProps = Pick<HeaderProps, "work" | "place" | "onPlace" | "plainChat" | "folded">;

function WorkLinks({ work, place, onPlace, plainChat, folded }: LinkProps) {
  const { runId } = place;
  // The receipt and the comparison have only what every page has. Their way back is the name before.
  const isBehind = pageName({ work, place }) !== null;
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
      folded={folded}
    >
      {isBehind ? null : (
        <>
          {plainChat === null && work.runs.length > 0 ? (
            // The log stays that of this run, also when a new path begins in another window.
            <Button
              {...linkTo("steps")}
              onClick={() => goTo("steps", shownRun(work, runId)?.runId)}
            >
              All steps
            </Button>
          ) : null}
          {work.runs.length > 1 ? <Button {...linkTo("compare")}>Compare</Button> : null}
          {shownRun(work, runId)?.endedAt ? <Button {...linkTo("receipt")}>Receipt</Button> : null}
        </>
      )}
    </PageLinks>
  );
}
