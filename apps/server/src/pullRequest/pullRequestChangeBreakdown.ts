import type { PullRequestChangeBreakdown } from "@combraton-base/contracts";
import { summarizeChangedFiles } from "@combraton-base/shared/changedFileKind";
import type { ProviderFileStats } from "@combraton-base/source-control-core/server/PullRequestProvider";

export function toChangeBreakdown(stats: ProviderFileStats): PullRequestChangeBreakdown {
  if (stats.truncated) return null;
  return summarizeChangedFiles(stats.files);
}
