// How many lines an edit put in and took out. Most agents send only its text, which stays here.
import type { OrchestrationV2TurnItem } from "@combraton-base/contracts";
import { linesChanged } from "@combraton/drawing";

/**
 * The same item, with its count where its text tells it. A text that ends with `cutMark` was cut to
 * be saved, so what it holds is too little.
 */
export function withEditLines(
  item: OrchestrationV2TurnItem,
  cutMark: string,
): OrchestrationV2TurnItem {
  if (item.type !== "file_change" || item.status !== "completed") return item;
  const { additions, deletions, diffStr } = item;
  if (additions !== undefined || deletions !== undefined || diffStr === undefined) return item;
  if (diffStr.endsWith(cutMark)) return item;
  const lines = linesChanged(diffStr);
  return lines === null ? item : { ...item, additions: lines.added, deletions: lines.removed };
}
