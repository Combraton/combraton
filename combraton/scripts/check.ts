// Runs all our checks, so one run shows everything that is wrong. `pnpm combraton:check`.
import { boundariesCheck } from "./check-boundaries.ts";
import { docsCheck } from "./check-docs.ts";
import { seamsCheck } from "./check-seams.ts";
import { runChecks } from "./repository.ts";

runChecks([seamsCheck, boundariesCheck, docsCheck]);
