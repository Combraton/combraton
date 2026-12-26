import { buildAFeature } from "./templates/build-a-feature.ts";
import { buildThenReview } from "./templates/build-then-review.ts";
import { fixABug } from "./templates/fix-a-bug.ts";
import { researchADecision } from "./templates/research-a-decision.ts";
import type { Template } from "./workflow.ts";

/** The templates that come with the app, in the order in which a person sees them. */
export const builtInTemplates: readonly Template[] = [
  buildThenReview,
  buildAFeature,
  fixABug,
  researchADecision,
];
