import type { CallError } from "@combraton/drawing/views";
import { type MemoryError, ProjectMemory } from "@combraton/memory";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { layerStore, Store } from "./store.ts";

/** Tells the app whether a project holds something of ours, which it cannot see in its own data. */
export class ProjectContents extends Context.Service<
  ProjectContents,
  {
    /** Whether it has work, also archived, or notes in its memory. */
    readonly hasAny: (projectId: string) => Effect.Effect<boolean, CallError | MemoryError>;
  }
>()("@combraton/server/project-contents/ProjectContents") {}

/** Looks in our own database. */
export const layerProjectContents = Layer.effect(
  ProjectContents,
  Effect.gen(function* () {
    const store = yield* Store;
    const memory = yield* ProjectMemory;
    return ProjectContents.of({
      hasAny: Effect.fn("ProjectContents.hasAny")(function* (projectId) {
        return (yield* store.hasWork(projectId)) || (yield* memory.hasNotes({ projectId }));
      }),
    });
  }),
).pipe(Layer.provide(layerStore));
