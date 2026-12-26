import { type ProjectPage, type TemplatePlace, useHost } from "../host.ts";
import { MemoryPage } from "../memory/memory-page.tsx";
import { PageGround } from "../parts/page.tsx";
import { EditTemplate } from "../template-edit/edit-template.tsx";
import { TemplatesPage } from "../templates/templates-page.tsx";
import { ProjectFrame } from "./project-frame.tsx";
import { ProjectGone } from "./project-gone.tsx";
import { ProjectWorkPage } from "./project-work-page.tsx";

interface ScreenProps {
  readonly projectId: string;
  /** "rules" and "setup" are the two parts at the end of the page of templates. */
  readonly page: ProjectPage;
  /** The template that is being changed, on the page of templates. */
  readonly template?: TemplatePlace | null;
}

const names = { memory: "Memory", templates: "Templates" } as const;

/** The pages of a project: all its work, its memory, and its templates with what its drawings and runs follow. */
export function ProjectScreen({ projectId, page, template = null }: ScreenProps) {
  const { projectName, isProjectGone } = useHost();
  if (page === "templates" && template) {
    return <EditTemplate projectId={projectId} place={template} />;
  }
  if (page === "work" && isProjectGone(projectId)) return <ProjectGone />;
  const shown = page === "memory" || page === "work" ? page : "templates";
  return (
    // Each page begins without the list of the one before.
    <ProjectFrame
      key={`${shown} ${projectId}`}
      projectId={projectId}
      name={shown === "work" ? projectName(projectId) || "Project" : names[shown]}
      page={shown}
    >
      {() => (
        <PageGround>
          {page === "work" ? (
            <ProjectWorkPage projectId={projectId} />
          ) : page === "memory" ? (
            <MemoryPage projectId={projectId} />
          ) : (
            <TemplatesPage projectId={projectId} part={page === "templates" ? null : page} />
          )}
        </PageGround>
      )}
    </ProjectFrame>
  );
}
