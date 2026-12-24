import { commandInSight } from "./rules/command.ts";
import type { Rule } from "./rules/rule.ts";
import {
  arrows,
  changesAreChecked,
  loopEnds,
  loopGoesBack,
  noCircles,
  oneWriterAtATime,
  somethingStarts,
} from "./rules/order.ts";
import { askBeforeRisk } from "./rules/risk.ts";
import { narrowRows, plainNames, saysWhatItGives, shortSummary } from "./rules/reading.ts";
import { blanksFit, complete, fewSteps, realQuestions, unique } from "./rules/steps.ts";

/** Every rule, by its number. The checker runs this list, and an agent that draws is told it. */
export const rules: readonly Rule[] = [
  complete,
  unique,
  arrows,
  noCircles,
  somethingStarts,
  loopGoesBack,
  loopEnds,
  oneWriterAtATime,
  changesAreChecked,
  realQuestions,
  blanksFit,
  fewSteps,
  askBeforeRisk,
  shortSummary,
  plainNames,
  saysWhatItGives,
  narrowRows,
  commandInSight,
];
