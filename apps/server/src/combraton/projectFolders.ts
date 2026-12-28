import { ProjectId } from "@combraton-base/contracts";
import * as HostProcess from "@combraton-base/shared/HostProcess";
import { type FolderPlace, Projects, projectsUnreadable } from "@combraton/server";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";

import * as ServerConfig from "../config.ts";
import { foldersThatAreNoProject } from "../project/AgentSessionScanner.ts";
import { scratchFolderRoot } from "../project/ManagedProjectFolders.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";
import { findPlace } from "./folderGit.ts";

/** Names the folder on the disk itself, so that a link or other capital letters lead to the same one. */
const onDisk = Effect.fnUntraced(
  function* (folder: string) {
    const fs = yield* FileSystem.FileSystem;
    const { dev, ino } = yield* fs.stat(folder);
    return Option.isSome(ino) ? `${dev}:${ino.value}` : null;
  },
  Effect.orElseSucceed(() => null),
);

/** Whether a folder is one of these. */
const isOneOf = Effect.fnUntraced(function* (folder: string, others: readonly string[]) {
  const here = yield* onDisk(folder);
  return here !== null && (yield* Effect.forEach(others, onDisk)).includes(here);
});

/** The folders that hold this one, the nearest first. */
const above = (path: Path.Path, folder: string): readonly string[] => {
  const parent = path.dirname(folder);
  return parent === folder ? [] : [parent, ...above(path, parent)];
};

/** What kind of place a folder is, by what lies there on this computer. */
const kindOf = Effect.fnUntraced(function* (folder: string, home: string, isBelowTop: boolean) {
  const path = yield* Path.Path;
  const { baseDir } = yield* ServerConfig.ServerConfig;
  if (yield* isOneOf(folder, [scratchFolderRoot(baseDir, path)])) return "noProject";
  if (yield* isOneOf(folder, [home])) return "home";
  const holding = ["Desktop", "Documents", "Downloads"].map((name) => path.join(home, name));
  const noProjects = [...foldersThatAreNoProject(home), ...holding, ...above(path, home)];
  if (yield* isOneOf(folder, noProjects)) return "aboveProjects";
  return isBelowTop ? "inRepository" : "own";
});

/** As short as a person writes it: a folder below their own begins with `~`. */
const shortName = (path: Path.Path, folder: string, home: string) =>
  folder.startsWith(home + path.sep) ? `~${folder.slice(home.length)}` : folder;

/** Gives what tells the kind and the short name of a folder on this computer. */
export const makePlaceOf = Effect.gen(function* () {
  const home = yield* HostProcess.HomeDirectory;
  const path = yield* Path.Path;
  const context = yield* Effect.context<
    FileSystem.FileSystem | Path.Path | ServerConfig.ServerConfig | VcsProcess.VcsProcess
  >();
  return Effect.fn("combraton.projectFolders.placeOf")(
    function* (folder: string) {
      const place = yield* findPlace(folder);
      const kind = yield* kindOf(folder, home, "top" in place && place.prefix !== "");
      const name = kind === "home" ? "~" : shortName(path, folder, home);
      const found: FolderPlace = { name, kind };
      if (!("top" in place)) return found;
      if (yield* isOneOf(place.top, [home])) return { ...found, repository: "your home folder" };
      const holdsHome = yield* isOneOf(place.top, above(path, home));
      return holdsHome ? { ...found, repository: place.top } : found;
    },
    Effect.catch(projectsUnreadable),
    Effect.provide(context),
  );
});

/** Tells our server where the files of a project of the app are, and what kind of place that is. */
export const layerProjectFolders = Layer.effect(
  Projects,
  Effect.gen(function* () {
    const projects = yield* ProjectService.ProjectService;
    return Projects.of({
      folderOf: Effect.fn("combraton.projectFolders.folderOf")(function* (projectId) {
        const project = yield* projects.getById(ProjectId.make(projectId));
        return Option.isSome(project) ? project.value.workspaceRoot : null;
      }, Effect.catch(projectsUnreadable)),
      placeOf: yield* makePlaceOf,
    });
  }),
);
