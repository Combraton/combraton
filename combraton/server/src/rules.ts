import { longestDrawingRules } from "@combraton/drawing";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { broken, wrongInput } from "./errors.ts";
import { projectFolderOf } from "./project-setup.ts";

const number = new Intl.NumberFormat("en-US");

/** Saves the person's own text for every agent that draws in this project. An empty one takes it away. */
export const saveDrawingRules = Effect.fn("saveDrawingRules")(function* (input: {
  readonly projectId: string;
  readonly text: string;
}) {
  const { projectId } = input;
  const sql = yield* SqlClient.SqlClient;
  yield* projectFolderOf(projectId);
  const row = { project_id: projectId, text: input.text.trim() };
  const { length } = row.text;
  if (length > longestDrawingRules) {
    return yield* wrongInput(
      `These rules have ${number.format(length)} characters. At most ${number.format(longestDrawingRules)} fit.`,
      "Keep only what every drawing in this project needs.",
    );
  }
  yield* sql`
    INSERT INTO drawing_rules ${sql.insert(row)}
    ON CONFLICT (project_id) DO UPDATE SET ${sql.update(row)}
  `.pipe(Effect.catch(broken("Combraton could not save these rules.")));
  return {};
});
