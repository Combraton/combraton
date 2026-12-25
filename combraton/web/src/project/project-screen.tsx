import { type ProjectPage, type TemplatePlace, useHost } from "../host.ts";
import { MemoryPage } from "../memory/memory-page.tsx";
import { Button, Choice } from "../parts/index.ts";
import { PageGround } from "../parts/page.tsx";
import { SetupPage } from "../setup/setup-page.tsx";
import { EditTemplate } from "../template-edit/edit-template.tsx";
import { DrawingRulesPage } from "../templates/drawing-rules-page.tsx";
import { TemplatesPage } from "../templates/templates-page.tsx";

interface ScreenProps {
  readonly projectId: string;
  readonly page: ProjectPage;
  /** The template that is being changed, on the page of templates. */
  readonly template?: TemplatePlace | null;
}

/** The pages of a project: its memory, its templates, the rules for its drawings and its new copies. */
export function ProjectScreen({ projectId, page, template = null }: ScreenProps) {
  const { PageHeader, projectName, openProject, back } = useHost();
  if (page === "templates" && template) {
    return <EditTemplate projectId={projectId} place={template} />;
  }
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
