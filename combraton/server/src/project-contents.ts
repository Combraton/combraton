import type { CallError } from "@combraton/drawing/views";
import { type MemoryError, ProjectMemory } from "@combraton/memory";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";

import { drawingRules, savedSetup } from "./project-setup.ts";
import { layerStore, Store } from "./store.ts";

/** Tells the app whether a project holds something of ours, which it cannot see in its own data. */
export class ProjectContents extends Context.Service<
  ProjectContents,
  {
    /**
     * Whether it has work, also archived, notes in its memory, drawing rules, or an answer about new
     * folders. Blank rules and an answer without a command and files are nothing.
     */
    readonly hasAny: (projectId: string) => Effect.Effect<boolean, CallError | MemoryError>;
  }
>()("@combraton/server/project-contents/ProjectContents") {}

/** Looks in our own database. */
export const layerProjectContents = Layer.effect(
  ProjectContents,
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const store = yield* Store;
    const memory = yield* ProjectMemory;
    return ProjectContents.of({
      hasAny: Effect.fn("ProjectContents.hasAny")(
        function* (projectId) {
          if (yield* store.hasWork(projectId)) return true;
          if (yield* memory.hasNotes({ projectId })) return true;
          if ((yield* drawingRules(projectId)).trim() !== "") return true;
          const setup = yield* savedSetup(projectId);
          return setup !== null && (!!setup.prepareCommand?.trim() || setup.copyFiles.length > 0);
        },
        Effect.provideService(SqlClient.SqlClient, sql),
      ),
    });
  }),
).pipe(Layer.provide(layerStore));
