import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { PageColumn, PageGround } from "../parts/page.tsx";
import { ProjectFrame } from "./project-frame.tsx";

/** The address of a project that the app does not have, or not any more. */
export function ProjectGone() {
  const { openProjects } = useHost();
  return (
    <ProjectFrame projectId={null} name="Project">
      {() => (
        <PageGround>
          <PageColumn>
            <div className="flex flex-col items-center gap-3 rounded-2xl border-[1.5px] border-dashed border-line-strong px-5 py-7 text-center text-sm">
              <p>This project is not in the app.</p>
              <Button onClick={openProjects}>All projects</Button>
            </div>
          </PageColumn>
        </PageGround>
      )}
    </ProjectFrame>
  );
}
