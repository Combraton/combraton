import type { CheckResult } from "@combraton/drawing";
import { useState } from "react";

import { Button, Choice } from "../parts/index.ts";
import { DescribeWay } from "./describe-way.tsx";
import { FileWay, OwnAgentWay } from "./file-way.tsx";
import { ReviewTemplate } from "./review-template.tsx";
import { WorkWay } from "./work-way.tsx";

const ways = [
  { value: "describe", label: "Describe it" },
  { value: "work", label: "From a drawing" },
  { value: "file", label: "From a file" },
  { value: "agent", label: "Your own agent" },
] as const;

type Way = (typeof ways)[number]["value"];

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
          onSaved={onSaved}
        />
      ) : (
        <>
          <div className="flex flex-wrap">
            <Choice label="How to make it" value={way} onChange={setWay} options={ways} />
          </div>
          {way === "describe" ? <DescribeWay projectId={projectId} onFound={setFound} /> : null}
          {way === "work" ? <WorkWay projectId={projectId} onFound={setFound} /> : null}
          {way === "file" ? <FileWay onFound={setFound} /> : null}
          {way === "agent" ? <OwnAgentWay onFound={setFound} /> : null}
        </>
      )}
    </section>
  );
}
