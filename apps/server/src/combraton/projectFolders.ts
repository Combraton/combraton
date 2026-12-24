import { ProjectId } from "@combraton-base/contracts";
import { Projects, projectsUnreadable } from "@combraton/server";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import * as ProjectService from "../project/ProjectService.ts";

/** Tells our server where the files of a project of the app are. */
export const layerProjectFolders = Layer.effect(
  Projects,
  Effect.gen(function* () {
    const projects = yield* ProjectService.ProjectService;
    return Projects.of({
      folderOf: Effect.fn("combraton.projectFolders.folderOf")(function* (projectId) {
        const project = yield* projects.getById(ProjectId.make(projectId));
        return Option.isSome(project) ? project.value.workspaceRoot : null;
      }, Effect.catch(projectsUnreadable)),
    });
  }),
);
