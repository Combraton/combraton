import { type ReactNode, useEffect, useRef } from "react";

import { type Host, HostContext, useHost, type WorkPlace } from "../host.ts";
import { Button, EmptyPlace, ProblemNote } from "../parts/index.ts";
import { useWork } from "../use-work.ts";
import { WorkScreen } from "./work-screen.tsx";

// The server reads the chat for the goal when a page begins to watch, so news of it watches anew.
function useAgainAt(news: string, again: () => void) {
  const known = useRef(news);
  useEffect(() => {
    const isNews = known.current !== "" && known.current !== news;
    known.current = news;
    if (isNews) again();
  }, [news, again]);
}

interface PageProps {
  readonly workId: string;
  readonly place: WorkPlace;
  /** Another word each time the person wrote in the chat that the work began with. Empty: not known. */
  readonly news?: string;
  /** What the app has to say or ask at this work, in a line of its own under the top line. */
  readonly note?: ReactNode;
}

/** The page of one piece of work, by its address. It follows the work while it is open. */
export function WorkPage({ workId, place, news = "", note }: PageProps) {
  const { state: work, problem, again } = useWork(workId);
  useAgainAt(news, again);
  const host = useHost();
  const { PageHeader } = host;
  // Whether both paths or one are shown stays as the person chose it on every way inside this work.
  const { paths } = place;
  const openWork: Host["openWork"] = (id, next) =>
    host.openWork(id, id === workId && paths ? { paths, ...next } : next);
  if (work !== null) {
    return (
      <HostContext value={{ ...host, openWork }}>
        <WorkScreen
          work={work}
          place={place}
          problem={problem}
          plainChat={null}
          note={note}
          onRetry={again}
          onPlace={(next) => openWork(workId, next)}
        />
      </HostContext>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader>
        <span className="flex-1" />
      </PageHeader>
      {note}
      {problem === null ? (
        <EmptyPlace>Loading the drawing…</EmptyPlace>
      ) : (
        <div className="p-3">
          <ProblemNote problem={problem}>
            <Button size="small" onClick={again}>
              Try again
            </Button>
          </ProblemNote>
        </div>
      )}
    </div>
  );
}
