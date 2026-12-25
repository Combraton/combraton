// Which template of a project is being changed, as the address of the page says it.
import type { TemplatePlace } from "@combraton/web";

/** What stands in the address. Without a template it is the list of them. */
export interface TemplateSearch {
  readonly template?: string | undefined;
  readonly step?: string | undefined;
}

const textOf = (value: unknown) => (typeof value === "string" && value !== "" ? value : undefined);

/** Reads what stands in an address, and leaves out what it does not know. */
export const readTemplateSearch = (raw: Record<string, unknown>): TemplateSearch => ({
  template: textOf(raw.template),
  step: textOf(raw.step),
});

/** The place that an address names, or `null`. */
export function templateOf(raw: Record<string, unknown>): TemplatePlace | null {
  const { template, step = null } = readTemplateSearch(raw);
  return template === undefined ? null : { id: template, stepId: step };
}

/** The address of a place. */
export const templateSearchOf = (place: TemplatePlace | null): TemplateSearch => ({
  ...(place === null ? {} : { template: place.id }),
  ...(place?.stepId ? { step: place.stepId } : {}),
});
