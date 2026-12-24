import type { Template } from "@combraton/drawing";
import { useCallback, useState } from "react";

import { type Calls, useCalls } from "../calls.ts";
import { Button, ProblemNote } from "../parts/index.ts";
import { keepKeyboard } from "../parts/keep-keyboard.ts";
import { useAnswer } from "../use-answer.ts";
import { TemplateMaker } from "./template-maker.tsx";
import { TemplateRow } from "./template-row.tsx";

const groups = [
  { from: "builtIn", title: "Built in", none: "" },
  { from: "yours", title: "Yours", none: "You have none yet. Press New template to make one." },
  {
    from: "project",
    title: "Shared with this project",
    none: "No template is saved in this project.",
  },
] as const;

interface ListProps {
  readonly projectId: string;
  /** How often something was saved or removed, so that the list is read again. */
  readonly changes: number;
  readonly onChanged: () => void;
}

type Broken = Awaited<ReturnType<Calls["listTemplates"]>>["broken"];

// Shared files of the project that hold no template, each with what is wrong in it.
function BrokenFiles({ files }: { readonly files: Broken }) {
  if (files.length === 0) return null;
  return (
    <ul aria-label="Files that cannot be used" className="flex flex-col gap-2">
      {files.map(({ file, text }) => (
        <li key={`${file} ${text}`}>
          <ProblemNote problem={{ message: `${file} cannot be used.`, nextAction: text }} />
        </li>
      ))}
    </ul>
  );
}

function Groups({
  projectId,
  templates,
  broken,
  onRemoved,
}: {
  readonly projectId: string;
  readonly templates: readonly Template[];
  readonly broken: Broken;
  readonly onRemoved: () => void;
}) {
  return groups.map(({ from, title, none }) => {
    const here = templates.filter((template) => template.from === from);
    const files = from === "project" ? broken : [];
    if (here.length === 0 && none === "") return null;
    return (
      <section key={from} aria-label={title} className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold text-muted-foreground">{title}</h2>
        {here.length + files.length === 0 ? (
          <p className="text-sm text-muted-foreground">{none}</p>
        ) : null}
        <ul className="flex flex-col gap-2">
          {here.map((template) => (
            <TemplateRow
              key={template.templateId}
              projectId={projectId}
              template={template}
              onRemoved={onRemoved}
            />
          ))}
        </ul>
        <BrokenFiles files={files} />
      </section>
    );
  });
}

// The templates themselves, or that they are on their way, or why they are not here.
function List({ projectId, changes, onChanged }: ListProps) {
  const { listTemplates } = useCalls();
  const ask = useCallback(() => listTemplates({ projectId }), [listTemplates, projectId]);
  const { value, problem } = useAnswer(ask, String(changes));
  if (problem) {
    return (
      <ProblemNote problem={problem}>
        <Button size="small" onClick={onChanged}>
          Try again
        </Button>
      </ProblemNote>
    );
  }
  if (value === null) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Loading the templates…
      </p>
    );
  }
  return <Groups projectId={projectId} {...value} onRemoved={onChanged} />;
}

/** The drawings a project can start from: ours, the project's own and the person's. */
export function TemplatesPage({ projectId }: { readonly projectId: string }) {
  const [changes, setChanges] = useState(0);
  const [making, setMaking] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const reload = () => setChanges((now) => now + 1);
  const make = () => {
    setSaved(null);
    setMaking(true);
  };
  const keep = (name: string) => {
    setSaved(name);
    setMaking(false);
    reload();
  };
  return (
    <div
      ref={keepKeyboard}
      tabIndex={-1}
      className="mx-auto flex w-full max-w-3xl flex-col gap-5 p-4 outline-none"
    >
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 basis-64 text-sm text-muted-foreground">
          A template is a drawing you can use again. It asks you for what is different each time.
        </p>
        {making ? null : (
          <Button look="main" onClick={make}>
            New template
          </Button>
        )}
      </div>
      {saved === null ? null : (
        <p role="status" className="text-sm font-medium wrap-anywhere">
          Saved "{saved}".
        </p>
      )}
      {making ? (
        <TemplateMaker projectId={projectId} onClose={() => setMaking(false)} onSaved={keep} />
      ) : null}
      <List projectId={projectId} changes={changes} onChanged={reload} />
    </div>
  );
}
