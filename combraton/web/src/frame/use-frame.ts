// Which level of the panel stands beside a drawing: the whole workflow, one step, or none. And the ways
// from one to the other.
import { type RefObject, useState } from "react";

import { focusCard } from "../drawing/focus-card.ts";
import { arriveAt } from "../drawing/use-arrival.ts";
import type { WholeTab, WorkPlace } from "../host.ts";
import { goToPart, type PlanPartName } from "../plan/plan-part.tsx";
import { shownRun, shownWorkflow } from "../work/reading.ts";
import type { WorkScreenProps } from "../work/work-screen-props.ts";
import { setHidden, useHidden } from "./hidden.ts";
import { useHeld } from "./use-held.ts";
import { focusIn, useThen } from "./use-then.ts";
import { firstTab } from "./whole-tabs.ts";

/** What stands beside the drawing, and every way to change that. */
export interface Frame {
  readonly level: "workflow" | "step" | "needsYou" | "schedule" | null;
  /** The step that is open. In a workflow of one step it opens by itself. */
  readonly stepId: string | null;
  /** The page has no room for both: the panel lies over the drawing, which waits until it goes. */
  readonly isNarrow: boolean;
  /** The drawing stands alone by itself: on a narrow page, or because the person hid the panel. */
  readonly isAlone: boolean;
  /** There is a level of the whole workflow. A normal chat has none. */
  readonly hasWorkflow: boolean;
  /** The tab of the whole workflow that was chosen last, or `null` before that. */
  readonly tab: WholeTab | null;
  /** Shows the whole workflow, on this tab or on the last one. */
  readonly toWorkflow: (tab?: WholeTab) => void;
  /** Shows one part of the Plan, with the keyboard on it. */
  readonly toPart: (part: PlanPartName) => void;
  /** Leads to the drawing, with nothing over it. */
  readonly toDrawing: () => void;
  /** Leads from a question about another run back to the result it came from. */
  readonly toResult: () => void;
  /** From the question before another run back to where it was asked, and the words for that way. */
  readonly back: { readonly label: string; readonly go: () => void };
  /** Hides the panel until the person shows it again, also on the next page. */
  readonly hide: () => void;
  readonly show: () => void;
  /** What Escape closes, or `null`. The whole workflow beside its drawing stays. */
  readonly close: (() => void) | null;
  /** Where Escape leads from a page without a drawing, or `null`. */
  readonly leave: (() => void) | null;
}

type FrameProps = Pick<WorkScreenProps, "work" | "place" | "onPlace" | "plainChat">;

const toTab = () => focusIn("[data-level] [role='tab'][aria-selected='true']");
const toShowButton = () => focusIn("[data-show-workflow]");

// A workflow of one step opens on that step.
function onlyStepOf({ work, place }: FrameProps): string | null {
  const steps = shownWorkflow(work, shownRun(work, place.runId))?.steps ?? [];
  return steps.length === 1 ? (steps[0]?.id ?? null) : null;
}

// The tab that was chosen last. It stays while a step is looked at.
function useLastTab({ whole }: WorkPlace): WholeTab | null {
  const [last, setLast] = useState(whole ?? null);
  if (whole !== undefined && whole !== last) setLast(whole);
  return whole ?? last;
}

function levelOf({ page }: WorkPlace, stepId: string | null, isShown: boolean): Frame["level"] {
  if (page === "needsYou") return page;
  if (page === "schedule") return isShown ? page : null;
  if (page !== "drawing" && page !== "steps") return null;
  if (stepId !== null) return "step";
  return isShown && page === "drawing" ? "workflow" : null;
}

const pagesBehind: readonly WorkPlace["page"][] = [
  "compare",
  "receipt",
  "workflow",
  "again",
  "from",
];

type Level = Pick<Frame, "level" | "stepId" | "isAlone" | "hasWorkflow" | "tab"> & {
  /** The workflow has one step, so the whole of it does not come by itself. */
  readonly isOneStep: boolean;
  /** The person leaves the panel. Until then it stays while words in it would be lost. */
  readonly letGo: () => void;
};

// What is open now. By itself nothing comes over a drawing, and nothing beside it that is hidden.
function useLevel(
  props: FrameProps,
  isNarrow: boolean | null,
  box: RefObject<HTMLElement | null>,
): Level {
  const { work, place, plainChat } = props;
  const { page, whole } = place;
  const isHidden = useHidden();
  const tab = useLastTab(place);
  const hasWorkflow = plainChat === null;
  const isAlone = isHidden || isNarrow !== false;
  const at = JSON.stringify([work.workId, page, place.stepId, whole]);
  const { isHeld, letGo } = useHeld(isAlone, at, box);
  const isBeside = !isAlone || isHeld;
  const onlyStep = hasWorkflow ? onlyStepOf(props) : null;
  const opensStep = page === "drawing" && whole === undefined && isBeside;
  const stepId = place.stepId ?? (opensStep ? onlyStep : null);
  const isShown = whole !== undefined || isBeside || page === "schedule";
  const level = levelOf(place, stepId, hasWorkflow && isShown);
  return { level, stepId, isAlone, hasWorkflow, tab, isOneStep: onlyStep !== null, letGo };
}

type Ways = Pick<Frame, "toWorkflow" | "toPart" | "toDrawing" | "toResult" | "hide" | "show">;

// The ways from what is open to the rest, each with a place for the keyboard.
function useWays(
  { work, place, onPlace }: FrameProps,
  { level, stepId, isAlone, tab, isOneStep, letGo }: Level,
  isNarrow: boolean | null,
  box: RefObject<HTMLElement | null>,
): Ways {
  const { page, runId, whole } = place;
  const then = useThen(box);
  // Named, it opens also where it would not come by itself.
  const named = tab ?? firstTab(work, shownRun(work, runId))?.name ?? "plan";
  const toCard = () => {
    if (stepId !== null) then(() => focusCard(stepId, shownRun(work, runId)?.path));
  };
  return {
    toWorkflow: (next) => {
      // On a narrow page the card lies under the panel.
      if (isNarrow || stepId === null) then(toTab);
      else toCard();
      const comesByItself = !isAlone && !isOneStep && next === undefined;
      onPlace(comesByItself ? { runId } : { runId, whole: next ?? named });
    },
    toPart: (part) => {
      onPlace({ runId, whole: "plan" });
      then(() => goToPart(part));
    },
    toDrawing: () => {
      if (level === "step") toCard();
      else then(toShowButton);
      letGo();
      onPlace({ runId });
    },
    toResult: () => {
      // While a step is chosen the same button stands there already, and goes with that page.
      then(() => !document.querySelector("[data-choosing]") && focusIn("[data-start-again]"));
      onPlace({ runId, whole: "result" });
    },
    hide: () => {
      then(toShowButton);
      letGo();
      setHidden(true);
      // Whoever chooses a step on the drawing still does without the panel.
      if (whole !== undefined) onPlace(page === "from" ? { page, runId } : { runId });
    },
    show: () => {
      then(toTab);
      setHidden(false);
      onPlace({ runId, whole: named });
    },
  };
}

// "Run it now" asks from the tab of the schedule, and every other question comes from the result.
const backFrom = (page: WorkPlace["page"], tab: WholeTab | null, ways: Ways): Frame["back"] =>
  page === "again" && tab === "schedule"
    ? { label: "Back to the schedule", go: () => ways.toWorkflow("schedule") }
    : { label: "Back to the result", go: ways.toResult };

/** The frame of the page in `box`. `isNarrow` is `null` until the page is measured. */
export function useFrame(
  props: FrameProps,
  isNarrow: boolean | null,
  box: RefObject<HTMLElement | null>,
): Frame {
  const { place, onPlace } = props;
  const { page, runId } = place;
  const open = useLevel(props, isNarrow, box);
  const ways = useWays(props, open, isNarrow, box);
  const { level, stepId, isAlone, hasWorkflow, tab } = open;
  const closeStep = () => {
    // Closing a panel stays on the page it was opened from.
    if (page === "steps") onPlace({ page, runId });
    else if (isAlone || !hasWorkflow) ways.toDrawing();
    else ways.toWorkflow();
  };
  const closes = {
    step: closeStep,
    needsYou: () => onPlace({ runId }),
    // Back to where it was opened: the tab of the schedule, or its part in the Plan.
    schedule: () => (tab === "schedule" ? ways.toWorkflow("schedule") : ways.toPart("schedule")),
    workflow: isNarrow ? ways.toDrawing : null,
  };
  const back = backFrom(page, tab, ways);
  const leave = () => {
    if (page === "again" || page === "from") {
      // From a step of the new run back to the question, and from there to where it was asked.
      if (stepId === null || page === "from") back.go();
      else onPlace({ page, runId });
      return;
    }
    arriveAt({ runId, stepId: null });
    onPlace({ runId });
  };
  return {
    ...ways,
    back,
    level,
    stepId,
    isAlone,
    hasWorkflow,
    tab,
    isNarrow: isNarrow === true,
    close: level === null ? null : closes[level],
    leave: pagesBehind.includes(page) ? leave : null,
  };
}
