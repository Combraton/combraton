import { type Host, HostContext, useHost, type WorkPlace } from "../host.ts";
import { Button, EmptyPlace, ProblemNote } from "../parts/index.ts";
import { useWork } from "../use-work.ts";
import { WorkScreen } from "./work-screen.tsx";

/** The page of one piece of work, by its address. It follows the work while it is open. */
export function WorkPage({
  workId,
  place,
}: {
  readonly workId: string;
  readonly place: WorkPlace;
}) {
  const { state: work, problem, again } = useWork(workId);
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
