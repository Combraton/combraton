import { use } from "react";

import { DrawnProjectContext, useHost } from "../host.ts";
import type { useView } from "./use-view.ts";
import { smallest } from "./view.ts";
import { smallStep } from "./zoom.tsx";

/**
 * One press of the button or the key that makes a drawing smaller. At its smallest it leads out to
 * the project, as the next larger thing. A key that is held down does not, and the wheel never asks.
 */
export function useSmaller({ view, zoom }: Pick<ReturnType<typeof useView>, "view" | "zoom">) {
  const { openProject } = useHost();
  const projectId = use(DrawnProjectContext);
  const leadsOut = projectId !== null && view.scale <= smallest;
  return {
    leadsOut,
    smaller: (event?: KeyboardEvent) => {
      if (!leadsOut) zoom(1 / smallStep);
      else if (!event?.repeat) openProject(projectId, "work");
    },
  };
}
