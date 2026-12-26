import { Problem, Template, Workflow } from "@combraton/drawing";
import * as Schema from "effect/Schema";

/** What is kept of a template that is being changed, so that a reload loses nothing. */
export const KeptTemplate = Schema.Struct({
  /** "new" is one that is not saved anywhere yet. */
  from: Schema.Literals(["builtIn", "project", "yours", "new"]),
  /** The template as it was when this window opened it. `null` for a new one. */
  saved: Schema.NullOr(Template),
  /** The drawing that the person began with. */
  first: Workflow,
  mine: Workflow,
  /** What only the server can find, and the drawing that it was found in. */
  found: Schema.Struct({
    workflow: Schema.NullOr(Workflow),
    problems: Schema.Array(Problem),
  }),
  /** Saving makes a file of the project, or changes the one that is there. */
  share: Schema.Boolean,
  /** What was sent to be saved and has no answer yet. The server may have it already. */
  sent: Schema.NullOr(
    Schema.Struct({
      workflow: Workflow,
      share: Schema.Boolean,
      /** The names of the templates that were there before. None of them can be the one sent. */
      there: Schema.Array(Schema.String),
    }),
  ),
});
export type KeptTemplate = typeof KeptTemplate.Type;
