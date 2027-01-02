import { layer as layerMemory } from "@combraton/memory";
import {
  layer,
  layerChatSteps,
  layerProjectContents,
  layerWorkflowReading,
} from "@combraton/server";
import * as Layer from "effect/Layer";

import { layer as layerScheduler } from "../scheduling/Scheduler.ts";
import { layerAppClock } from "./appClock.ts";
import { layerChats } from "./chats.ts";
import { layerDatabase } from "./database.ts";
import { layerDrawingRunsOfApp } from "./drawingRuns.ts";
import { layerRunFolders } from "./folders.ts";
import { layerPrograms } from "./programs.ts";
import { layerProjectFolders } from "./projectFolders.ts";
import { layerReadyAgents } from "./readyAgents.ts";
import { layerRunBranches } from "./runBranches.ts";
import { layerTelegram } from "./telegram.ts";
import { layerWorkflowChats } from "./workflowChats.ts";

/** Everything of ours that runs in the app's server, put together once for all connections. */
export const layerCombraton = layerTelegram.pipe(
  Layer.provideMerge(layer),
  // These and the memory go on to the app too, for the tools of the agents.
  Layer.provideMerge(Layer.mergeAll(layerChatSteps, layerProjectContents, layerWorkflowReading)),
  Layer.provide(layerDrawingRunsOfApp),
  Layer.provideMerge(layerMemory),
  Layer.provide(layerRunFolders),
  Layer.provide(layerRunBranches),
  Layer.provide(layerPrograms),
  Layer.provide(layerReadyAgents),
  Layer.provide([layerChats, layerWorkflowChats]),
  Layer.provide(layerAppClock.pipe(Layer.provide(layerScheduler))),
  Layer.provide(layerDatabase),
  // After our database, because the projects are in the one of the app.
  Layer.provide(layerProjectFolders),
);
