// A made up home folder with our server in it, for what the app says about the folder of a project.
// oxlint-disable effecttsgo/node-builtin-import -- the tests make folders themselves
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import * as HostProcess from "@combraton-base/shared/HostProcess";
import { layer as layerMemory } from "@combraton/memory";
import { layerFakeDrawingRuns } from "@combraton/runner/testing";
import {
  CombratonServer,
  layer as layerServer,
  Programs,
  Projects,
  type ToShow,
} from "@combraton/server";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { git, layerFoldersIn, makeProject } from "./folderTestkit.ts";
import { layerNoAgents } from "./noAgentsTestkit.ts";
import { makePlaceOf, makeTopOf } from "./projectFolders.ts";

/** A folder below the home folder as the app writes it, with the separator of this computer. */
export const short = (name: string) => NodePath.join("~", name);

/** The real service of the run folders, with a data folder of its own. */
export const layerGit = layerFoldersIn({ prefix: "project folders é " });

/** Makes the first commit of a repository, with these files. */
export const commit = Effect.fnUntraced(function* (folder: string, ...files: readonly string[]) {
  yield* git(folder, "add", ...files);
  const person = ["-c", "user.name=A", "-c", "user.email=a@example.com"];
  yield* git(folder, ...person, "commit", "--quiet", "-m", "First");
});

const workflow = {
  format: "combraton.workflow/1",
  name: "Test it",
  summary: "The tests run.",
  useWhen: "Something changed.",
  blanks: [],
  steps: [{ kind: "check", id: "tests", name: "Run the tests", command: "npm test", after: [] }],
  loops: [],
} as const;

/**
 * A made up home folder, and our server, in which the id of a project is its folder. `shown` is what a
 * program of the person got.
 */
export const makeHome = Effect.gen(function* () {
  const { folder: shop, parent: home } = yield* makeProject();
  const data = NodePath.join(home, ".data");
  const layerProjects = Layer.effect(
    Projects,
    Effect.gen(function* () {
      const folderOf = (id: string) => Effect.succeed(id);
      return { folderOf, placeOf: yield* makePlaceOf, topOf: yield* makeTopOf };
    }),
  );
  const shown: ToShow[] = [];
  const show = Effect.fnUntraced(function* (what: ToShow) {
    return yield* Effect.sync(() => void shown.push(what));
  });
  const context = yield* Layer.build(
    layerServer.pipe(
      Layer.provide(Layer.succeed(Programs, { show })),
      Layer.provide(layerNoAgents),
      Layer.provide(layerFakeDrawingRuns),
      Layer.provide(layerMemory),
      Layer.provide(layerProjects),
      Layer.provide(layerFoldersIn(data)),
    ),
  ).pipe(Effect.provideService(HostProcess.HomeDirectory, home));
  const server = Context.get(context, CombratonServer);
  const make = (projectId: string) =>
    server.createWork({
      projectId,
      goal: "Go",
      from: { kind: "workflow", workflow },
      chatId: null,
    });
  /** Why Run is refused there, as the page gets it. */
  const refused = Effect.fnUntraced(function* (projectId: string) {
    const { workId } = yield* make(projectId);
    const { reason, message, nextAction, offer } = yield* Effect.flip(
      server.startRun({ workId, seen: 1 }),
    );
    return { reason, says: `${message} ${nextAction}`, offer };
  });
  const folder = (name: string) => {
    const made = NodePath.join(home, name);
    NodeFS.mkdirSync(made, { recursive: true });
    return made;
  };
  return { home, shop, data, server, make, refused, folder, shown };
});
