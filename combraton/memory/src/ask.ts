import * as Effect from "effect/Effect";

import type { ProjectFiles } from "./files.ts";
import { now, notFound, saying } from "./errors.ts";
import type { FreshnessOf } from "./freshness.ts";
import type { Project, ProjectMemory } from "./memory.ts";
import { makePack, outsideText, packThatWasKept, packToKeep } from "./pack.ts";
import { makeSearch, possiblePaths } from "./search.ts";
import type { Store } from "./store.ts";
import { mostWords } from "./words.ts";

type Service = ProjectMemory["Service"];

/** Makes `ask`: what matters for a goal, as text for a brief, and kept when it is for a step. */
export const makeAsk = (
  store: Store,
  files: ProjectFiles,
  freshnessOf: FreshnessOf,
): Service["ask"] => {
  const search = makeSearch(store);

  const answer = Effect.fn("combraton.memory.answer")(function* (
    project: Project,
    goal: string,
    asked: readonly string[],
  ) {
    const kept = yield* files.keptPaths(project.folder, asked);
    const outside = asked.filter((_, index) => kept[index] === undefined);
    const inGoal = yield* files.keptPaths(project.folder, possiblePaths(goal));
    const paths = [...kept, ...inGoal].filter((path) => path !== undefined);
    const { memories, leftOut, wordsLeftOut } = yield* search(project.id, goal, paths);
    const tooManyWords = `Only the first ${mostWords} different words of the goal were searched.`;
    return makePack({
      found: yield* freshnessOf(project.folder, memories),
      leftOut,
      notSearched: [
        ...(wordsLeftOut > 0 ? [tooManyWords] : []),
        ...(outside.length > 0 ? [outsideText(outside)] : []),
      ],
    });
  });

  return Effect.fn("combraton.memory.ask")(function* ({ project, goal, files: asked, givenTo }) {
    const pack = yield* answer(project, goal, asked);
    if (givenTo === null) return pack;
    const { runId, stepId, round } = givenTo;
    const kept = yield* packToKeep(pack);
    const at = yield* now;
    // The same round again means that the step was started again: it got this answer.
    yield* store.sql`
      INSERT OR REPLACE INTO memory_given (run_id, step_id, round, project_id, pack_json, at)
      VALUES (${runId}, ${stepId}, ${round}, ${project.id}, ${kept}, ${at})`;
    return pack;
  }, saying("The memory could not be searched."));
};

/** Makes `show`: word for word what `ask` gave to a step in one round. */
export const makeShow = ({ sql }: Store): Service["show"] =>
  Effect.fn("combraton.memory.show")(function* ({ project, runId, stepId, round }) {
    const [row] = yield* sql<{ pack_json: string }>`
      SELECT pack_json FROM memory_given WHERE project_id = ${project.id}
        AND run_id = ${runId} AND step_id = ${stepId} AND round = ${round}`;
    if (!row) return yield* notFound("This step was given nothing from memory.");
    return yield* packThatWasKept(row.pack_json);
  }, saying("What this step was given could not be read."));
