// A step that was added on one page and opens on another, where its name gets the keyboard.
let added: { readonly workId: string; readonly stepId: string } | null = null;

/** Remembers the step until its page asks for it. Only the last one counts. */
export function tellAdded(workId: string, stepId: string): void {
  added = { workId, stepId };
}

/** Whether this step was just added somewhere else. It is said once. */
export function takeAdded(workId: string, stepId: string): boolean {
  if (added?.workId !== workId || added.stepId !== stepId) return false;
  added = null;
  return true;
}
