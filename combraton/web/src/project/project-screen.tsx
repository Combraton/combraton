import type { ProjectPage, TemplatePlace } from "../host.ts";
import { MemoryPage } from "../memory/memory-page.tsx";
import { PageGround } from "../parts/page.tsx";
import { EditTemplate } from "../template-edit/edit-template.tsx";
import { TemplatesPage } from "../templates/templates-page.tsx";
import { ProjectFrame } from "./project-frame.tsx";

interface ScreenProps {
  readonly projectId: string;
  /** "rules" and "setup" are the two parts at the end of the page of templates. */
  readonly page: ProjectPage;
  /** The template that is being changed, on the page of templates. */
  readonly template?: TemplatePlace | null;
}

/** The pages of a project: its memory, and its templates with what its drawings and runs follow. */
export function ProjectScreen({ projectId, page, template = null }: ScreenProps) {
  if (page === "templates" && template) {
    return <EditTemplate projectId={projectId} place={template} />;
  }
  const shown = page === "memory" ? page : "templates";
  return (
    // Each page begins without the list of the one before.
    <ProjectFrame
      key={`${shown} ${projectId}`}
      projectId={projectId}
      name={shown === "memory" ? "Memory" : "Templates"}
      page={shown}
    >
      {() => (
        <PageGround>
          {page === "memory" ? (
            <MemoryPage projectId={projectId} />
          ) : (
            <TemplatesPage projectId={projectId} part={page === "templates" ? null : page} />
          )}
        </PageGround>
      )}
    </ProjectFrame>
  );
}
