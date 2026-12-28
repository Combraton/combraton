import { modelName } from "@combraton/drawing";
import type { ModelSelection, ServerProvider } from "@combraton-base/contracts";
import { worksWithOf } from "@combraton-base/shared/stepModel";

/**
 * What stands below an agent in "Default for each agent", or `null`: why another model is used than
 * the chosen one, and that Ultracode is on, because then a drawing can cost many times more.
 */
export function agentDefaultNote(
  provider: ServerProvider,
  chosen: string | undefined,
  shown: ModelSelection | null,
): string | null {
  const listed = provider.models.map(({ slug, name }) => ({ model: slug, name }));
  const notes = [
    chosen !== undefined && chosen !== shown?.model
      ? `${modelName(chosen, listed)} is hidden or not offered now, so this one is used.`
      : null,
    shown !== null && worksWithOf(provider, shown).ultracode
      ? "Ultracode is on: each step that names no model can start many agents at once."
      : null,
  ].filter((note) => note !== null);
  return notes.length === 0 ? null : notes.join(" ");
}
