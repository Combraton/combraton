import * as Effect from "effect/Effect";

import type { ProjectFiles } from "./files.ts";
import { now, notFound, saying } from "./errors.ts";
import type { FreshnessOf } from "./freshness.ts";
import { oneSpace } from "./marks.ts";
import type { Memory, Project, ProjectMemory, WordsOfRun } from "./memory.ts";
import { makePack, outsideText, packThatWasKept, packToKeep, turnedOff } from "./pack.ts";
import { makeSearch, possiblePaths } from "./search.ts";
import { asList, type Store } from "./store.ts";
import { mostWords } from "./words.ts";

type Service = ProjectMemory["Service"];
type Question = Parameters<Service["ask"]>[0];

/**
 * Gives the notes with what the person wrote for their runs, as that is now. The saved quote only
 * says that the agent pointed at it. Words that stand in the goal are no older ones.
 */
const withWordsNow = Effect.fnUntraced(function* (
  memories: readonly Memory[],
  { goal, settledRuns = [], wordsNow }: Pick<Question, "goal" | "settledRuns" | "wordsNow">,
) {
  const inGoal = oneSpace(goal);
  const runIdOf = ({ quote, source }: Memory) => (quote === undefined ? null : source.runId);
  const asked = settledRuns.filter((id) => memories.some((one) => runIdOf(one) === id));
  const none: ReadonlyMap<string, WordsOfRun> = new Map();
  const words = wordsNow && asked.length > 0 ? yield* wordsNow(asked) : none;
  return memories.map((one) => {
    const { quote: _mark, ...memory } = one;
    const { text: quote, at: savedAt } = words.get(runIdOf(one) ?? "") ?? {};
    if (quote === undefined || savedAt === undefined || inGoal.includes(quote)) return memory;
    // A confirmed note counts with its own text, and since the day on which it was saved.
    return memory.confirmed ? { ...memory, quote } : { ...memory, quote, savedAt };
  });
});

/**
 * The notes with the words of now, without those that the person does not want told here. Each other
 * note that would tell the same words of theirs goes too.
 */
const toldNow = Effect.fnUntraced(function* (
  sql: Store["sql"],
  found: readonly Memory[],
  question: Pick<Question, "goal" | "settledRuns" | "wordsNow" | "without">,
) {
  const memories = yield* withWordsNow(found, question);
  const { without: ids = [] } = question;
  if (ids.length === 0) return memories;
  const rows = yield* sql<{ run_id: string | null }>`
    SELECT run_id FROM memories WHERE quote IS NOT NULL AND NOT confirmed
      AND memory_id IN (SELECT value FROM json_each(${asList(ids)}))`;
  const runs = new Set(rows.map((row) => row.run_id));
  const tellsWords = ({ confirmed, quote, source }: Memory) =>
    !confirmed && quote !== undefined && runs.has(source.runId);
  return memories.filter((one) => !ids.includes(one.id) && !tellsWords(one));
});

type Round = Parameters<Service["show"]>[0];

const readGiven = Effect.fn("combraton.memory.readGiven")(function* (
  sql: Store["sql"],
  project: Pick<Project, "id">,
  { runId, stepId, round }: Omit<Round, "project">,
) {
  const [row] = yield* sql<{ pack_json: string }>`
    SELECT pack_json FROM memory_given WHERE project_id = ${project.id}
      AND run_id = ${runId} AND step_id = ${stepId} AND round = ${round}`;
  return row && (yield* packThatWasKept(row.pack_json));
});

/** Makes `ask`: what matters for a goal, as text for a brief, and kept when it is for a step. */
export const makeAsk = (
  store: Store,
  files: ProjectFiles,
  freshnessOf: FreshnessOf,
): Service["ask"] => {
  const search = makeSearch(store);

  const answer = Effect.fn("combraton.memory.answer")(function* (
    question: Omit<Question, "givenTo">,
  ) {
    const { project, goal, files: asked } = question;
    const { otherPaths = [], unsureSteps = [], settledRuns = [] } = question;
    const kept = yield* files.keptPaths(project.folder, asked);
    const outside = asked.filter((_, index) => kept[index] === undefined);
    const inGoal = yield* files.keptPaths(project.folder, possiblePaths(goal));
    const paths = [...kept, ...inGoal].filter((path) => path !== undefined);
    const where = { projectId: project.id, otherPaths, unsureSteps, settledRuns };
    const { memories, leftOut, wordsLeftOut } = yield* search(where, goal, paths);
    const tooManyWords = `Only the first ${mostWords} different words of the goal were searched.`;
    return makePack({
      found: yield* freshnessOf(project.folder, yield* toldNow(store.sql, memories, question)),
      leftOut,
      notSearched: [
        ...(wordsLeftOut > 0 ? [tooManyWords] : []),
        ...(outside.length > 0 ? [outsideText(outside)] : []),
      ],
    });
  });

  return Effect.fn("combraton.memory.ask")(function* (question) {
    const { project, givenTo } = question;
    // Before anything else: what a round was given earlier is not given again either.
    if (!(yield* store.isOn(project.id))) return turnedOff;
    if (givenTo === null) return yield* answer(question);
    // The same round again means that the step was started again: it gets the same brief.
    const before = yield* readGiven(store.sql, project, givenTo);
    if (before) return before;
    const { runId, stepId, round } = givenTo;
    const pack = yield* answer(question);
    const kept = yield* packToKeep(pack);
    const at = yield* now;
    yield* store.sql`
      INSERT INTO memory_given (run_id, step_id, round, project_id, pack_json, at)
      VALUES (${runId}, ${stepId}, ${round}, ${project.id}, ${kept}, ${at})
      ON CONFLICT DO NOTHING`;
    // Another one may have asked for this round in the meantime. What is kept is what counts.
    return (yield* readGiven(store.sql, project, givenTo)) ?? pack;
  }, saying("The memory could not be searched."));
};

/** Makes `show`: word for word what `ask` gave to a step in one round. */
export const makeShow = ({ sql }: Store): Service["show"] =>
  Effect.fn("combraton.memory.show")(function* ({ project, ...round }) {
    const given = yield* readGiven(sql, project, round);
    return given ?? (yield* notFound("This step was given nothing from memory."));
  }, saying("What this step was given could not be read."));
