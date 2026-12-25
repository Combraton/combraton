import { type ProjectPage, useHost } from "../host.ts";
import { MemoryPage } from "../memory/memory-page.tsx";
import { Button, Choice } from "../parts/index.ts";
import { PageGround } from "../parts/page.tsx";
import { SetupPage } from "../setup/setup-page.tsx";
import { DrawingRulesPage } from "../templates/drawing-rules-page.tsx";
import { TemplatesPage } from "../templates/templates-page.tsx";

/** The pages of a project: its memory, its templates, the rules for its drawings and its new copies. */
export function ProjectScreen({
  projectId,
  page,
}: {
  readonly projectId: string;
  readonly page: ProjectPage;
}) {
  const { PageHeader, projectName, openProject, back } = useHost();
  return (
    <div className="@container flex min-h-0 flex-1 flex-col bg-background text-foreground">
      <PageHeader>
        {/* On a phone the pages stand on a line of their own, below the name and "Back". */}
        <div className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium @max-2xl:contents">
          <h1 className="min-w-0 truncate @max-2xl:flex-1">{projectName(projectId)}</h1>
          <div className="flex shrink-0 @max-2xl:order-last @max-2xl:w-full @max-2xl:overflow-x-auto">
            <Choice
              label="Pages of this project"
              value={page}
              onChange={(next) => openProject(projectId, next)}
              options={[
                { value: "memory", label: "Memory" },
                { value: "templates", label: "Templates" },
                { value: "rules", label: "Drawing rules" },
                { value: "setup", label: "Before a run" },
              ]}
            />
          </div>
        </div>
        <Button look="quiet" size="small" onClick={back}>
          Back
        </Button>
      </PageHeader>
      <PageGround>
        {page === "memory" ? (
          <MemoryPage projectId={projectId} />
        ) : page === "templates" ? (
          <TemplatesPage projectId={projectId} />
        ) : page === "setup" ? (
          <SetupPage projectId={projectId} />
        ) : (
          <DrawingRulesPage projectId={projectId} />
        )}
      </PageGround>
    </div>
  );
}
