import { builtInTemplates } from "@combraton/drawing";
import * as Effect from "effect/Effect";

/** The templates that a project can start from. Today these are the ones that come with the app. */
export const listTemplates = () => Effect.succeed({ templates: builtInTemplates, broken: [] });
