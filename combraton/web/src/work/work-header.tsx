import { useHost } from "../host.ts";
import { Badge, Button, ViewSwitch } from "../parts/index.ts";
import { chatToShow, openRequests } from "./reading.ts";
import type { WorkScreenProps } from "./work-screen-props.ts";

/** The top bar of a piece of work: where we are, the switch to the chat, and what needs you. */
export function WorkHeader({ work, place, onPlace }: WorkScreenProps) {
  const { PageHeader, projectName, openChat } = useHost();
  const chatId = chatToShow(work, place);
  return (
    <PageHeader>
      <div className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium">
        <span className="shrink-0 text-muted-foreground max-lg:hidden">
          {projectName(work.projectId)}
        </span>
        <span aria-hidden className="text-icon-muted max-lg:hidden">
          /
        </span>
        <h1 className="min-w-0 truncate">{work.title}</h1>
        <ViewSwitch
          view="drawing"
          noChat={chatId === null ? "No agent has a chat here yet." : undefined}
          onChange={() => {
            if (chatId !== null) openChat(chatId);
          }}
        />
      </div>
      <WorkLinks work={work} place={place} onPlace={onPlace} />
    </PageHeader>
  );
}

function WorkLinks({ work, place, onPlace }: Pick<WorkScreenProps, "work" | "place" | "onPlace">) {
  const { openProject } = useHost();
  const waiting = openRequests(work);
  const { runId } = place;
  return (
    <nav aria-label="This work and its project" className="flex shrink-0 items-center gap-1">
      <Button
        look="quiet"
        size="small"
        aria-pressed={place.page === "needsYou"}
        onClick={() => onPlace({ runId, page: place.page === "needsYou" ? "drawing" : "needsYou" })}
      >
        Needs you
        {waiting > 0 ? <Badge look="needsYou">{waiting}</Badge> : null}
      </Button>
      <Button look="quiet" size="small" onClick={() => openProject(work.projectId, "memory")}>
        Memory
      </Button>
      <Button look="quiet" size="small" onClick={() => openProject(work.projectId, "templates")}>
        Templates
      </Button>
    </nav>
  );
}
