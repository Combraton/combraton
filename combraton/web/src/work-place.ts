// Where a person is inside a piece of work. The address of its page says the same.

/** The tabs that the whole workflow can have, by the names that stand in an address. */
export const wholeTabs = ["result", "chat", "changes", "plan", "runs", "schedule"] as const;
/** One tab of the whole workflow. */
export type WholeTab = (typeof wholeTabs)[number];

/**
 * What a work's page shows. `stepId` is the step in the side panel, and `runId` the path it is of.
 * "workflow" is the whole workflow on a page of its own, without the drawing, "again" the question
 * before another run, and "from" the one from which step of `runId` it is to start: `stepId`, once
 * that is chosen.
 */
export interface WorkPlace {
  readonly page:
    | "drawing"
    | "workflow"
    | "steps"
    | "needsYou"
    | "schedule"
    | "compare"
    | "receipt"
    | "again"
    | "from";
  /** `null` means the newest run. */
  readonly runId: string | null;
  readonly stepId: string | null;
  /** Whether the drawing shows both paths or only that of `runId`, once the person has chosen. */
  readonly paths?: "both" | "one";
  /** The panel of the step opens on its changes, if it has any, and else on its chat. */
  readonly tab?: "changes";
  /**
   * The tab of the whole workflow, where somebody asked for it. The panel then shows it also where
   * it is hidden or has no room of its own.
   */
  readonly whole?: WholeTab;
}
