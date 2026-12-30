// The tabs of the whole workflow, in their order. A new one is a file of its own and one line here.
import type { RunView, WorkView } from "@combraton/drawing/views";
import type { ComponentType } from "react";

import { RunsCount, RunsTab } from "../again/runs-tab.tsx";
import { AskFoot } from "../ask/ask-box.tsx";
import { AskTab } from "../ask/ask-tab.tsx";
import { problemsBeforeRun } from "../edit/checks.ts";
import { ChangesCount, ChangesTab } from "../files/changes-tab.tsx";
import type { WholeTab, WorkPlace } from "../host.ts";
import type { PlanPartName } from "../plan/plan-part.tsx";
import { PlanTab } from "../plan/plan-tab.tsx";
import { isOver } from "../receipt/words.ts";
import { ResultFoot } from "../result/foot.tsx";
import { ResultTab } from "../result/result-tab.tsx";
import { ScheduleTab } from "../schedule/schedule-tab.tsx";

/** What every tab gets. The frame around it scrolls. */
export interface WholeTabProps {
  readonly work: WorkView;
  /** The run on screen, or `null` before the first. */
  readonly run: RunView | null;
  readonly place: WorkPlace;
  /** Goes to another place of this work, such as `{ runId, stepId }` for one of its steps. */
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  /** Shows one part of the Plan, with the keyboard on it. */
  readonly toPart: (part: PlanPartName) => void;
}

interface TabLine {
  readonly name: WholeTab;
  readonly label: string;
  /** Whether it has something true to show now. A tab with nothing in it does not stand there. */
  readonly isThere: (of: Pick<WholeTabProps, "work" | "run">) => boolean;
  /** Whether it opens before all others now, because something in it holds the person up. */
  readonly opensFirst?: (of: Pick<WholeTabProps, "work" | "run">) => boolean;
  readonly Body: ComponentType<WholeTabProps>;
  /** Stands behind the label once there is a run, such as the number of files. */
  readonly Count?: ComponentType<{ readonly run: RunView }>;
  /** Stands below what the tab shows and does not scroll with it. */
  readonly Foot?: ComponentType<WholeTabProps>;
}

// A draft with an open answer or a broken rule cannot run, and both are mended in the Plan.
function isHeldUp({ work, run }: Pick<WholeTabProps, "work" | "run">): boolean {
  const { state, canRun, workflow, values } = work;
  if (run !== null || state !== "draft" || workflow === null) return false;
  return (
    !canRun || problemsBeforeRun({ workflow, values }).some(({ level }) => level === "mustFix")
  );
}

const lines: readonly TabLine[] = [
  {
    name: "result",
    label: "Result",
    isThere: ({ run }) => run !== null && (isOver(run) || run.mergedAt !== null),
    Body: ResultTab,
    Foot: ResultFoot,
  },
  { name: "chat", label: "Chat", isThere: () => true, Body: AskTab, Foot: AskFoot },
  {
    name: "changes",
    label: "Changes",
    isThere: ({ run }) => run !== null,
    Body: ChangesTab,
    Count: ChangesCount,
  },
  {
    name: "plan",
    label: "Plan",
    isThere: () => true,
    opensFirst: isHeldUp,
    Body: PlanTab,
  },
  { name: "runs", label: "Runs", isThere: () => true, Body: RunsTab, Count: RunsCount },
  {
    name: "schedule",
    label: "Schedule",
    isThere: ({ work }) => work.schedule !== undefined,
    Body: ScheduleTab,
  },
];

/** The tab that opens while the person has chosen none. */
export function firstTab(work: WorkView, run: RunView | null): TabLine | undefined {
  const tabs = tabsOf(work, run);
  return tabs.find(({ opensFirst }) => opensFirst?.({ work, run })) ?? tabs[0];
}

/** The tabs that this workflow has now. */
export const tabsOf = (work: WorkView, run: RunView | null): readonly TabLine[] =>
  lines.filter(({ isThere }) => isThere({ work, run }));
