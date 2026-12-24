import type { CheckResult } from "@combraton/drawing";
import { useState } from "react";

import { Button, Choice } from "../parts/index.ts";
import { DescribeWay } from "./describe-way.tsx";
import { FileWay, OwnAgentWay } from "./file-way.tsx";
import { wayTexts } from "./kept.ts";
import { ReviewTemplate } from "./review-template.tsx";
import { WorkWay } from "./work-way.tsx";

const ways = [
  { value: "describe", label: "Describe it" },
  { value: "work", label: "From a drawing" },
  { value: "file", label: "From a file" },
  { value: "agent", label: "Your own agent" },
] as const;

type Way = (typeof ways)[number]["value"];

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
  if (way === "work") return <WorkWay projectId={projectId} onFound={onFound} />;
  if (way === "file") return <FileWay kept={`${projectId} file`} onFound={onFound} />;
  if (way === "agent") return <OwnAgentWay kept={`${projectId} agent`} onFound={onFound} />;
  return <DescribeWay projectId={projectId} onFound={onFound} onWriting={onWriting} />;
}

/** The four ways to a new template. Each ends in the same look at it before it is saved. */
export function TemplateMaker({
  projectId,
  onClose,
  onSaved,
}: {
  readonly projectId: string;
  readonly onClose: () => void;
  readonly onSaved: (name: string) => void;
}) {
  const [way, setWay] = useState<Way>("describe");
  const [found, setFound] = useState<CheckResult | null>(null);
  const [writing, setWriting] = useState(false);
  const options = ways.map((one) => ({
    ...one,
    whyNot: writing && one.value !== "describe" ? "An agent is writing." : undefined,
  }));
  const saved = (name: string) => {
    wayTexts.forget(`${projectId} `);
    onSaved(name);
  };
  return (
    <section
      aria-label="New template"
      className="flex flex-col gap-4 rounded-xl border bg-card p-4 text-card-foreground"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex-1 text-base font-semibold">New template</h2>
        <Button look="quiet" size="small" onClick={onClose}>
          Close
        </Button>
      </div>
      {found ? (
        <ReviewTemplate
          projectId={projectId}
          found={found}
          onBack={() => setFound(null)}
          onSaved={saved}
        />
      ) : (
        <>
          <div className="flex flex-wrap">
            <Choice label="How to make it" value={way} onChange={setWay} options={options} />
          </div>
          <WayForm way={way} projectId={projectId} onFound={setFound} onWriting={setWriting} />
        </>
      )}
    </section>
  );
}
