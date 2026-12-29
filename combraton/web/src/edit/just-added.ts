// A step that was added a moment ago, whose panel opens with its name to write.
let added: { readonly workId: string | null; readonly stepId: string } | null = null;

/** Remembers the step until its panel is open. Only the last one counts. A template has no work. */
export function tellAdded(workId: string | null, stepId: string): void {
  added = { workId, stepId };
}

/** Whether this step was just added. */
export const isAdded = (workId: string | null, stepId: string): boolean =>
  added?.workId === workId && added.stepId === stepId;

/** Its panel is open now. */
export function forgetAdded(): void {
  added = null;
}
