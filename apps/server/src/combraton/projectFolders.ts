import { ProjectId } from "@combraton-base/contracts";
import * as HostProcess from "@combraton-base/shared/HostProcess";
import {
  type FolderPlace,
  folderUnreadable,
  Projects,
  projectsUnreadable,
} from "@combraton/server";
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
import { findPlace, isWithoutFiles } from "./folderGit.ts";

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

/** Whether a folder is the top of a drive: `D:\`, or a place where a system shows another drive. */
export const isTopOfDrive = (path: Pick<Path.Path, "dirname">, folder: string) => {
  const parent = path.dirname(folder);
  return (
    parent === folder ||
    ["/Volumes", "/mnt", "/media", "/run/media"].includes(parent) ||
    ["/media", "/run/media"].includes(path.dirname(parent))
  );
};

type Found = Effect.Success<ReturnType<typeof findPlace>>;

/** What kind of place a folder is, by what lies there on this computer. */
const kindOf = Effect.fnUntraced(function* (folder: string, home: string, place: Found) {
  const path = yield* Path.Path;
  const fs = yield* FileSystem.FileSystem;
  const { baseDir } = yield* ServerConfig.ServerConfig;
  if (yield* isOneOf(folder, [scratchFolderRoot(baseDir, path)])) return "noProject";
  if (yield* isOneOf(folder, [home])) return "home";
  const real = yield* fs.realPath(folder).pipe(Effect.orElseSucceed(() => folder));
  if ("reason" in place && isWithoutFiles(place.reason)) {
    return real.split(path.sep).includes(".git") ? "insideGit" : "bareRepository";
  }
  const names = ["Desktop", "Documents", "Downloads", "Library", "AppData"];
  const holding = names.map((name) => path.join(home, name));
  const noProjects = [...foldersThatAreNoProject(home), ...holding, ...above(path, home)];
  if (isTopOfDrive(path, real) || (yield* isOneOf(folder, noProjects))) return "aboveProjects";
  return "top" in place && place.prefix !== "" ? "inRepository" : "own";
});

// Nobody waits longer than this for advice, also not in a folder with thousands of others in it.
const looksAt = 1000;
const looksFor = "1 second";
type Inside = Pick<FolderPlace, "holds" | "isUnsure">;
const unsure: Inside = { isUnsure: true };
const nothing = Effect.succeed<Inside>({});

/** What is known about repositories that lie directly in a folder, after a look that ends soon. */
const repositoriesIn = Effect.fnUntraced(
  function* (folder: string) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const names = (yield* fs.readDirectory(folder)).toSorted();
    const found = yield* Effect.filter(
      names.slice(0, looksAt),
      (name) => fs.exists(path.join(folder, name, ".git")).pipe(Effect.orElseSucceed(() => false)),
      { concurrency: 32 },
    );
    if (found.length > 0) return { holds: found };
    return names.length > looksAt ? unsure : {};
  },
  Effect.timeout(looksFor),
  Effect.orElseSucceed(() => unsure),
);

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
      const kind = yield* kindOf(folder, home, place);
      const name = kind === "home" ? "~" : shortName(path, folder, home);
      const found: FolderPlace = { name, kind };
      // Only where "git init" could be the advice.
      const inside = kind === "own" || kind === "inRepository" ? repositoriesIn(folder) : nothing;
      if ("reason" in place) return { ...found, ...(yield* inside) };
      const isHome = yield* isOneOf(place.top, [home]);
      if (!isHome && !(yield* isOneOf(place.top, above(path, home)))) return found;
      const repository = isHome ? "your home folder" : place.top;
      return { ...found, repository, ...(yield* inside) };
    },
    Effect.catch(folderUnreadable),
    Effect.provide(context),
  );
});

/** Gives what finds the top of the repository of a folder. */
export const makeTopOf = Effect.gen(function* () {
  const context = yield* Effect.context<
    FileSystem.FileSystem | Path.Path | VcsProcess.VcsProcess
  >();
  return Effect.fn("combraton.projectFolders.topOf")(
    function* (folder: string) {
      const place = yield* findPlace(folder);
      return "top" in place ? place.top : null;
    },
    Effect.orElseSucceed(() => null),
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
      topOf: yield* makeTopOf,
    });
  }),
);
