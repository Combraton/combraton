import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Layer from "effect/Layer";

import { layerDrawings } from "./draw.ts";
import { layerFollowing } from "./following.ts";
import { type Handlers, makeHandlers } from "./handlers.ts";
import { layerLive } from "./live.ts";
import { layerWorkflowProposing } from "./propose.ts";
import { layerRunLooks } from "./run-looks.ts";
import { layerSchedules } from "./run-on-schedule.ts";
import { layerShownDrawings } from "./shown-drawings.ts";
import { layerStore } from "./store.ts";
import { layerWorkflowCopies } from "./workflow-copies.ts";

/** Our whole server side: one function for every call of the page, apart from those about Telegram. */
export class CombratonServer extends Context.Service<CombratonServer, Handlers>()(
  "@combraton/server/combraton-server/CombratonServer",
) {}

/**
 * The one server of the app. All connected pages share it. It needs our database, the projects of
 * the app, its clock, and the runner with its folders. It goes on with every run that was open, and
 * starts the work that has a schedule.
 */
export const layer = Layer.effect(CombratonServer, makeHandlers).pipe(
  Layer.merge(layerSchedules),
  // It has no call of the page. It stands here because it waits in the same row and tells the same pages.
  Layer.merge(layerWorkflowProposing),
  Layer.provide(layerDrawings),
  Layer.provide([layerWorkflowCopies, layerShownDrawings]),
  Layer.provide(layerFollowing),
  Layer.provide(layerRunLooks),
  Layer.provide(layerLive),
  Layer.provide(layerStore),
  Layer.provide([SecureRandom.layerWebCrypto, Digest.layerWebCrypto]),
);
