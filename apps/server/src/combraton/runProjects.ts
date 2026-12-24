import { RunnerError } from "@combraton/runner";
import { ProjectId } from "@combraton-base/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import * as ProjectService from "../project/ProjectService.ts";

/**
 * Which project a folder works for. Every chat belongs to a project, and a step names only its
 * folder. A run says it again before each of its moves, so a restart loses nothing.
 */
export class RunProjects extends Context.Service<
  RunProjects,
  {
    readonly add: (folder: string, projectId: string) => void;
    /** A folder that no run named is looked up as the project's own. */
    readonly of: (folder: string) => Effect.Effect<ProjectId, RunnerError>;
  }
>()("combraton/combraton/runProjects") {}

/** Remembers the folders of the runs that are at work. */
export const layerRunProjects = Layer.effect(
  RunProjects,
  Effect.gen(function* () {
    const projects = yield* ProjectService.ProjectService;
    const known = new Map<string, ProjectId>();
    return RunProjects.of({
      add: (folder, projectId) => {
        known.set(folder, ProjectId.make(projectId));
      },
      of: Effect.fn("stepRunner.of")(function* (folder) {
        const projectId = known.get(folder);
        if (projectId !== undefined) return projectId;
        const project = yield* projects.getByWorkspaceRoot(folder).pipe(
          Effect.mapError((cause) => {
            const message = "The project of this run could not be read.";
            return new RunnerError({ why: "failed", message, cause });
          }),
        );
        if (Option.isSome(project)) return project.value.id;
        const message = "This folder belongs to no project.";
        return yield* new RunnerError({ why: "notFound", message });
      }),
    });
  }),
);
