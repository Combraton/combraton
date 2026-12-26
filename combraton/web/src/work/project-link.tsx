import { useHost } from "../host.ts";
import { useKeyHint } from "../keys/page-keys.tsx";
import { WholeName } from "../parts/whole-name.tsx";

/** The name of a project in the top line. It leads to the page of the project. */
export function ProjectLink({
  projectId,
  className = "",
}: {
  readonly projectId: string;
  readonly className?: string;
}) {
  const { projectName, openProject } = useHost();
  const hint = useKeyHint()("navigation.project");
  const name = projectName(projectId);
  return (
    <WholeName name={`${name}${hint}`}>
      <button
        type="button"
        onClick={() => openProject(projectId, "work")}
        className={`min-w-0 cursor-pointer truncate rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring ${className}`}
      >
        {name}
      </button>
    </WholeName>
  );
}
