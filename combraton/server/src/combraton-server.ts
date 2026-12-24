import * as Context from "effect/Context";
import * as Layer from "effect/Layer";

import { type Handlers, makeHandlers } from "./handlers.ts";

/** Our whole server side: one function for every call of the page. */
export class CombratonServer extends Context.Service<CombratonServer, Handlers>()(
  "@combraton/server/combraton-server/CombratonServer",
) {}

/** The one server of the app. All connected pages share it. */
export const layer = Layer.effect(CombratonServer, makeHandlers);
