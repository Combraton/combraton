// Runs all our checks, so one run shows everything that is wrong. `pnpm combraton:check`.
import { boundariesCheck } from "./check-boundaries.ts";
import { docsCheck } from "./check-docs.ts";
import { nameCheck } from "./check-name.ts";
import { seamsCheck } from "./check-seams.ts";
import { wordsCheck } from "./check-words.ts";
import { runChecks } from "./repository.ts";

runChecks([seamsCheck, nameCheck, boundariesCheck, docsCheck, wordsCheck]);
