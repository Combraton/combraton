// The place inside a piece of work, as the address of its page says it.
import { plainDrawing, wholeTabs, type WorkPlace } from "@combraton/web";

const pages = [
  "workflow",
  "steps",
  "needsYou",
  "schedule",
  "compare",
  "receipt",
  "again",
  "from",
] as const;
const choices = ["both", "one"] as const;
const tabs = ["changes"] as const;

/** What stands in the address. What is left out is as in the plain drawing. */
export interface WorkSearch {
  readonly page?: (typeof pages)[number] | undefined;
  readonly run?: string | undefined;
  readonly step?: string | undefined;
  readonly paths?: (typeof choices)[number] | undefined;
  readonly tab?: (typeof tabs)[number] | undefined;
  /** The tab of the whole workflow. */
  readonly whole?: (typeof wholeTabs)[number] | undefined;
}

const textOf = (value: unknown) => (typeof value === "string" && value !== "" ? value : undefined);

/** Reads what stands in an address, and leaves out what it does not know. */
export const readSearch = (raw: Record<string, unknown>): WorkSearch => ({
  page: pages.find((page) => page === raw.page),
  run: textOf(raw.run),
  step: textOf(raw.step),
  paths: choices.find((choice) => choice === raw.paths),
  tab: tabs.find((tab) => tab === raw.tab),
  whole: wholeTabs.find((tab) => tab === raw.whole),
});

/** The place that an address names. */
export function placeOf(raw: Record<string, unknown>): WorkPlace {
  const { page = plainDrawing.page, run = null, step = null, paths, tab, whole } = readSearch(raw);
  return {
    page,
    runId: run,
    stepId: step,
    ...(paths ? { paths } : {}),
    ...(tab ? { tab } : {}),
    ...(whole ? { whole } : {}),
  };
}

/** The address of a place. */
export const searchOf = ({ page, runId, stepId, paths, tab, whole }: WorkPlace): WorkSearch => ({
  ...(page === "drawing" ? {} : { page }),
  ...(runId === null ? {} : { run: runId }),
  ...(stepId === null ? {} : { step: stepId }),
  ...(paths ? { paths } : {}),
  ...(tab ? { tab } : {}),
  ...(whole ? { whole } : {}),
});
