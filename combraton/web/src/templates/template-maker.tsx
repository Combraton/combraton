import type { CheckResult } from "@combraton/drawing";
import { FileIcon, PencilIcon } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { Button, Dialog, DrawingIcon } from "../parts/index.ts";
import { useHost } from "../host.ts";
import { openNewTemplate } from "../template-edit/open-templates.ts";
import { DescribeWay } from "./describe-way.tsx";
import { FileFaults } from "./file-faults.tsx";
import { FileWay, OwnAgentWay } from "./file-way.tsx";
import { useNewPlace, wayTexts, wayTicks } from "./kept.ts";
import { ReviewTemplate } from "./review-template.tsx";
import { WorkWay } from "./work-way.tsx";

/** How a new template comes to be. */
export type Way = "describe" | "work" | "file" | "agent";

const titles: Readonly<Record<Way, string>> = {
  describe: "Describe it",
  work: "From one of your workflows",
  file: "Bring a file",
  agent: "Use your own agent",
};

// "agent" has a button of its own on the page.
const rows: readonly { readonly way: Way; readonly says: string; readonly icon: ReactNode }[] = [
  {
    way: "describe",
    says: "An agent draws it. You change it, then save.",
    icon: <PencilIcon aria-hidden />,
  },
  { way: "work", says: "Keep a drawing that worked.", icon: <DrawingIcon /> },
  {
    way: "file",
    says: "A template made somewhere else. The checker reads it first.",
    icon: <FileIcon aria-hidden />,
  },
];

function WayRows({ onPick }: { readonly onPick: (way: Way) => void }) {
  return (
    <div role="group" aria-label="How to make it" className="flex flex-col gap-3">
      {rows.map(({ way, says, icon }) => (
        <button
          key={way}
          type="button"
          aria-label={titles[way]}
          aria-describedby={`way-${way}`}
          onClick={() => onPick(way)}
          className="flex cursor-pointer items-start gap-3 rounded-[10px] border border-line-strong px-3 py-2.5 text-start outline-none hover:border-line-loud hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0"
        >
          {icon}
          <span className="min-w-0">
            <span className="block text-sm font-bold">{titles[way]}</span>
            <span id={`way-${way}`} className="block text-[0.8125rem] text-muted-foreground">
              {says}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}

function WayForm({
  way,
  projectId,
  onFound,
  onWriting,
}: {
  readonly way: Way;
  readonly projectId: string;
  readonly onFound: (found: CheckResult) => void;
  readonly onWriting: (writing: boolean) => void;
}) {
  const place = useNewPlace(projectId);
  if (way === "work") return <WorkWay projectId={projectId} onFound={onFound} />;
  if (way === "file") return <FileWay kept={`${projectId} file`} {...{ place, onFound }} />;
  if (way === "agent") return <OwnAgentWay kept={`${projectId} agent`} {...{ place, onFound }} />;
  return <DescribeWay projectId={projectId} onFound={onFound} onWriting={onWriting} />;
}

function Foot({
  writing,
  onOther,
  onClose,
}: {
  readonly writing: boolean;
  /** Missing where there is no other way to go back to. */
  readonly onOther: (() => void) | undefined;
  readonly onClose: () => void;
}) {
  return (
    <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
      {onOther ? (
        <Button
          look="quiet"
          disabled={writing}
          aria-label={writing ? "Other ways. An agent is writing." : undefined}
          onClick={onOther}
        >
          Other ways
        </Button>
      ) : null}
      <Button onClick={onClose}>Close</Button>
    </div>
  );
}

// What an agent, a file or a workflow brought is changed on the canvas. Without a drawing in it, it stays here.
function useOpensOnCanvas(projectId: string, onNothing: (made: CheckResult) => void) {
  const { openProject } = useHost();
  // An agent can be done after the person closed this. Then nothing takes them away from their page.
  const isHere = useRef(false);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);
  return (made: CheckResult) => {
    if (!isHere.current) return;
    if (!made.workflow) return onNothing(made);
    const id = openNewTemplate(projectId, made, made.workflow);
    openProject(projectId, "templates", { id, stepId: null });
  };
}

interface MakerProps {
  readonly projectId: string;
  /** Opens one way at once, or `null` for the list of them. */
  readonly startAt: Way | null;
  readonly onClose: () => void;
  readonly onSaved: (name: string) => void;
}

/** The ways to a new template. Each ends on the canvas, or in a look at it before it is saved. */
export function TemplateMaker({ projectId, startAt, onClose, onSaved }: MakerProps) {
  const [way, setWay] = useState(startAt);
  const [found, setFound] = useState<CheckResult | null>(null);
  const [writing, setWriting] = useState(false);
  const openIt = useOpensOnCanvas(projectId, setFound);
  const show = (made: CheckResult) => {
    // Faults of a file are said first, and what a person's own agent wrote is read here.
    const staysHere = way === "agent" || (way === "file" && !made.canRun);
    return staysHere ? setFound(made) : openIt(made);
  };
  const startOver = () => setFound(null);
  const back = startAt === null && !found ? () => setWay(null) : undefined;
  const saved = (name: string) => {
    wayTexts.forget(`${projectId} `);
    wayTicks.forget(`${projectId} `);
    onSaved(name);
  };
  return (
    <Dialog
      title={way === null || found ? "New template" : titles[way]}
      wide={way !== null}
      cross={way === null}
      focusTitle={found ? 2 : way === null ? 0 : 1}
      // Escape or a click beside it would throw away what an agent wrote. "Close" still closes.
      holds={writing || found !== null}
      onClose={onClose}
    >
      {way === null ? (
        <WayRows onPick={setWay} />
      ) : found === null ? (
        <WayForm way={way} projectId={projectId} onFound={show} onWriting={setWriting} />
      ) : way === "file" ? (
        <FileFaults found={found} onOpen={openIt} onBack={startOver} />
      ) : (
        <ReviewTemplate {...{ projectId, found }} onBack={startOver} onSaved={saved} />
      )}
      {way === null ? null : <Foot writing={writing} onOther={back} onClose={onClose} />}
    </Dialog>
  );
}
