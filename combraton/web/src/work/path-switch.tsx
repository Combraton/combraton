// The switch "First path | New path", the same on the receipt and over all steps.
import type { RunView } from "@combraton/drawing/views";

import type { WorkPlace } from "../host.ts";
import { Choice } from "../parts/choice.tsx";
import { drawnPaths } from "../drawing/two-paths.ts";

/** Goes from one path to the other and stays on the page the person is on. */
export function PathSwitch({
  label,
  runs,
  run,
  page,
  onPlace,
}: {
  /** What the switch changes here, for screen readers. */
  readonly label: string;
  readonly runs: readonly RunView[];
  readonly run: RunView;
  readonly page: WorkPlace["page"];
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}) {
  return (
    <Choice
      label={label}
      value={run.path}
      options={runs.map(({ path }) => ({ value: path, label: drawnPaths[path] }))}
      onChange={(path) => {
        const other = runs.find((one) => one.path === path);
        if (other) onPlace({ page, runId: other.runId });
      }}
    />
  );
}
