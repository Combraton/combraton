import { buildThenReview } from "./templates/build-then-review.ts";
import type { Template } from "./workflow.ts";

/** The templates that come with the app, in the order in which a person sees them. */
export const builtInTemplates: readonly Template[] = [buildThenReview];
