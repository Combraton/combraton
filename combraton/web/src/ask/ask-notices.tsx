// What stands right above the box, because it changes what the box is good for: something waits for the
// person at its own place, or the agent that would answer cannot.
import { type AgentId, agentNames } from "@combraton/drawing";
import type { OpenRequest, RunView, WorkView } from "@combraton/drawing/views";
import { CircleQuestionMarkIcon, TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";

import { useHost, type WorkPlace } from "../host.ts";
import { Button, breakButtons } from "../parts/button.tsx";
import { counted } from "../receipt/words.ts";
import { stepName, stepsOfNow } from "../work/reading.ts";
import { StepName } from "./step-names.tsx";

/** Something that waits for the person, with the run that it is in. */
interface Waits {
  readonly run: RunView;
  readonly request: OpenRequest;
}

type ToPlace = (place: Partial<WorkPlace>) => void;

/** What waits for the person in this work, that of the run on screen first. */
function waitingIn(work: WorkView, shown: RunView | null): readonly Waits[] {
  const runs = [...work.runs].toSorted((one) => (one.runId === shown?.runId ? -1 : 0));
  return runs.flatMap((run) => run.requests.map((request) => ({ run, request })));
}

function Notice({
  sign,
  title,
  children,
  buttons,
}: {
  readonly sign: ReactNode;
  readonly title: string;
  readonly children: ReactNode;
  readonly buttons: ReactNode;
}) {
  return (
    <div
      className={`flex items-start gap-2.5 rounded-xl border border-warning bg-warning/8 px-3.5 py-2.5 ${breakButtons} [&>svg]:mt-0.5 [&>svg]:size-4.5 [&>svg]:shrink-0 [&>svg]:text-warning-foreground`}
    >
      {sign}
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-[1_1_14rem] wrap-anywhere">
          <p className="text-sm font-semibold">{title}</p>
          <p className="text-[0.8125rem] leading-4.5 text-soft">{children}</p>
        </div>
        {buttons}
      </div>
    </div>
  );
}

function titleOf({ run, request }: Waits): string {
  const name = `“${stepName(run.workflow, request.stepId)}”`;
  return request.kind === "permission"
    ? `${name} asks for a permission`
    : `${name} asks you something`;
}

/** Says that something waits for the person, and leads to it: the box below is no place to answer. */
export function WaitsNotice({
  work,
  run,
  onPlace,
}: {
  readonly work: WorkView;
  readonly run: RunView | null;
  readonly onPlace: ToPlace;
}) {
  const waiting = waitingIn(work, run);
  const [first] = waiting;
  if (first === undefined) return null;
  const { runId } = first.run;
  const goesOn = stepsOfNow(first.run).works.length > 0 ? "Other steps go on." : "The run waits.";
  const sign = <CircleQuestionMarkIcon aria-hidden />;
  if (waiting.length > 1) {
    return (
      <Notice
        sign={sign}
        title={`${counted(waiting.length, "thing")} wait for you`}
        buttons={
          <Button size="small" onClick={() => onPlace({ page: "needsYou", runId })}>
            Show what waits
          </Button>
        }
      >
        {goesOn} They cannot be answered in the box below.
      </Notice>
    );
  }
  const { request } = first;
  return (
    <Notice
      sign={sign}
      title={titleOf(first)}
      buttons={
        <Button size="small" onClick={() => onPlace({ runId, stepId: request.stepId })}>
          {request.kind === "permission" ? "Go to the request" : "Go to the question"}
        </Button>
      }
    >
      {goesOn} It cannot be answered in the box below.
    </Notice>
  );
}

// Whether it surely waited already when these words were sent. A question of the drawing is asked when its
// step starts. When an agent asked something nobody has saved, so of that nothing is said here.
function waitedAt(saidAt: string, { run, request }: Waits): boolean {
  if (request.kind !== "question") return false;
  const { startedAt } = run.steps.find(({ stepId }) => stepId === request.stepId) ?? {};
  return typeof startedAt === "string" && Date.parse(startedAt) <= Date.parse(saidAt);
}

/** Under the newest words of the person, for what waited already then: they can have been meant for it. */
export function StillWaits({
  work,
  run,
  saidAt,
}: {
  readonly work: WorkView;
  readonly run: RunView | null;
  /** When the person sent these words. */
  readonly saidAt: string;
}) {
  const waiting = waitingIn(work, run).filter((one) => waitedAt(saidAt, one));
  const [first] = waiting;
  if (first === undefined) return null;
  const look = "text-end text-[0.8125rem] leading-5.5 text-muted-foreground";
  if (waiting.length > 1) {
    return (
      <p className={look}>
        {counted(waiting.length, "thing")} still wait for you. Each is answered at its step.
      </p>
    );
  }
  const name = stepName(first.run.workflow, first.request.stepId);
  return (
    <p className={look}>
      {/* A name leads into the run on screen. The notice above the box leads into another one too. */}
      {first.run === run ? <StepName name={name} /> : `“${name}”`} still waits for you. It is
      answered at its step.
    </p>
  );
}

/** Says that the chosen agent cannot answer now, and who could. */
export function NotReadyNotice({
  agent,
  othersWork,
  others,
  onChoose,
}: {
  readonly agent: AgentId;
  /** Another agent is at work in the run now. */
  readonly othersWork: boolean;
  /** Those that can answer here. */
  readonly others: readonly AgentId[];
  readonly onChoose: (agent: AgentId) => void;
}) {
  const { isSignedOut, openAgentSettings } = useHost();
  const name = agentNames[agent];
  const signedOut = isSignedOut(agent);
  const [other] = others;
  return (
    <Notice
      sign={<TriangleAlertIcon aria-hidden />}
      title={signedOut ? `${name} is not signed in` : `${name} is not ready`}
      buttons={
        <div className="flex max-w-full basis-full flex-wrap gap-2">
          <Button look="main" size="small" onClick={openAgentSettings}>
            {signedOut ? `Sign in to ${name}` : "Look in the settings"}
          </Button>
          {other === undefined ? null : (
            <Button size="small" onClick={() => onChoose(other)}>
              Let {agentNames[other]} answer here
            </Button>
          )}
        </div>
      }
    >
      So this chat cannot answer. {othersWork ? "Steps of other agents go on. " : null}Your words
      stay in the box.
    </Notice>
  );
}
