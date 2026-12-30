// The three ways to start again. After a run that failed, the step that failed stands first.
import type { RunView, StartPlaces } from "@combraton/drawing/views";
import {
  ChevronRightIcon,
  CopyIcon,
  GitBranchIcon,
  type LucideIcon,
  RefreshCwIcon,
} from "lucide-react";
import { type ReactNode, useCallback } from "react";

import { useCalls } from "../calls.ts";
import type { WorkPlace } from "../host.ts";
import { newsOf } from "../receipt/words.ts";
import { type Answered, useAnswer } from "../use-answer.ts";
import type { StartAgainProps } from "./start-again.tsx";
import {
  type CanStart,
  copyWords,
  failsAgainWords,
  fromStepWords,
  runAgainWords,
  takenWords,
  whyNoPlace,
} from "./start-words.ts";

const rowLook =
  "group flex w-full gap-2.75 text-start text-[0.8125rem] leading-4.75 outline-none enabled:cursor-pointer focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";

function Way({
  Icon,
  title,
  onPress,
  isFirst = false,
  children,
}: {
  readonly Icon: LucideIcon;
  readonly title: string;
  /** `null` while it cannot be done. Then `children` say why. */
  readonly onPress: (() => void) | null;
  /** The one to take before all others. */
  readonly isFirst?: boolean;
  readonly children: ReactNode;
}) {
  const place = isFirst
    ? "rounded-xl border border-foreground bg-card px-3.5 py-3"
    : "px-4 py-2.75 enabled:hover:bg-accent";
  return (
    <li className={isFirst ? "px-3 pb-3" : "border-t"}>
      <button
        type="button"
        data-way
        disabled={onPress === null}
        // The second click of a double click belongs to the first one.
        onClick={({ detail }) => (detail > 1 ? undefined : onPress?.())}
        className={`${rowLook} ${place}`}
      >
        <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-soft" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 wrap-anywhere">
          <span className="flex flex-wrap items-baseline gap-x-2">
            <strong className="text-[0.875rem] font-bold group-disabled:text-muted-foreground">
              {title}
            </strong>
            {isFirst ? <span className="text-xs text-soft">It failed there</span> : null}
          </span>
          {children}
        </span>
        {isFirst || onPress === null ? null : (
          <ChevronRightIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        )}
      </button>
    </li>
  );
}

// The page behind this way is not built yet.
const NotYet = () => <span className="text-muted-foreground">Not there yet.</span>;

const Fact = ({ name, children }: { readonly name: string; readonly children: string }) => (
  <span className="grid grid-cols-[5.5rem_1fr] gap-x-2">
    <span className="text-muted-foreground">{name} </span>
    <span>{children}</span>
  </span>
);

function FromFailed({
  work,
  run,
  place,
  onPress,
}: Pick<StartAgainProps, "work" | "run"> & {
  readonly place: CanStart;
  readonly onPress: () => void;
}) {
  const { title, taken, notTaken } = takenWords(run, place);
  const failsAgain = failsAgainWords(work, run, place.stepId);
  return (
    <Way Icon={GitBranchIcon} {...{ title, onPress }} isFirst>
      <span>{fromStepWords}</span>
      <span className="flex flex-col gap-0.5 py-0.5">
        <Fact name="Taken over">{taken}</Fact>
        <Fact name="Not taken">{notTaken}</Fact>
      </span>
      {failsAgain === null ? null : <span>{failsAgain}</span>}
    </Way>
  );
}

function FromStep({
  run,
  value,
  problem,
  onPress,
}: Answered<StartPlaces> & { readonly run: RunView; readonly onPress: () => void }) {
  const why = value ? whyNoPlace(run, value.places) : null;
  // What the server says of all steps at once, such as a drawing that cannot run.
  const refused = value === null && problem ? `${problem.message} ${problem.nextAction}` : null;
  return (
    <Way
      Icon={GitBranchIcon}
      title="Start from a step"
      onPress={why === null && refused === null ? onPress : null}
    >
      <span>{why ?? refused ?? fromStepWords}</span>
    </Way>
  );
}

/** Each way with what it does. `close` puts the box away when one was chosen. */
export function Ways({
  work,
  run,
  onPlace,
  close,
}: StartAgainProps & { readonly close: () => void }) {
  const { startPlaces } = useCalls();
  const { runId } = run;
  const ask = useCallback(() => startPlaces({ runId }), [startPlaces, runId]);
  const { value, problem } = useAnswer(ask, `${newsOf(run)} ${work.version}`);
  const failed = value?.places.find(
    (one): one is CanStart => one.canStart && one.stepId === value.recommended,
  );
  const goTo = (place: Partial<WorkPlace>) => {
    close();
    onPlace({ runId, ...place });
  };
  // The step that failed stands first. Coming later, it would push the others away under the pointer.
  if (run.state === "ended" && value === null && problem === null) {
    return <p className="border-t px-4 py-3 text-[0.84375rem]">Looking at this run…</p>;
  }
  return (
    <ul className="flex min-h-0 flex-col overflow-auto">
      {failed ? (
        <FromFailed
          {...{ work, run }}
          place={failed}
          onPress={() => goTo({ page: "from", stepId: failed.stepId })}
        />
      ) : null}
      <Way Icon={RefreshCwIcon} title="Run it again" onPress={() => goTo({ page: "again" })}>
        <span>{runAgainWords(work, run)}</span>
      </Way>
      {failed ? null : (
        <FromStep {...{ run, value, problem }} onPress={() => goTo({ page: "from" })} />
      )}
      <Way Icon={CopyIcon} title="Copy with a new goal" onPress={null}>
        <span>{copyWords(work, run)}</span>
        <NotYet />
      </Way>
    </ul>
  );
}
