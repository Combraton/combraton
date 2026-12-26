import type { Template } from "@combraton/drawing";
import { ArrowDownIcon, PlusIcon } from "lucide-react";
import { useCallback, useState } from "react";

import { type Calls, useCalls } from "../calls.ts";
import { Button, ProblemNote } from "../parts/index.ts";
import { PageColumn, PageTop } from "../parts/page.tsx";
import { useAnswer } from "../use-answer.ts";
import { ProjectParts } from "./project-parts.tsx";
import { useSavedNote } from "./saved-note.ts";
import { TemplateCard } from "./template-card.tsx";
import { TemplateMaker, type Way } from "./template-maker.tsx";
import { type Part, useParts } from "./use-parts.ts";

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
        <h3 className="text-sm font-semibold text-muted-foreground">{title}</h3>
        {here.length + files.length === 0 ? (
          <p className="text-sm text-muted-foreground">{none}</p>
        ) : null}
        <ul className="grid grid-cols-1 gap-3.5 @xl/page:grid-cols-2 @4xl/page:grid-cols-3">
          {here.map((template) => (
            <TemplateCard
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

function Head({ onMake }: { readonly onMake: (startAt: Way | null) => void }) {
  return (
    <PageTop
      title="Templates"
      sentence="A template is a drawing you can use again. It asks you for what is different each time."
    >
      <Button onClick={() => onMake("agent")}>Use your own agent</Button>
      <Button look="main" onClick={() => onMake(null)}>
        <PlusIcon aria-hidden />
        New template
      </Button>
    </PageTop>
  );
}

// The way down, past the templates, to what else the drawings and runs of this project follow.
function LinksDown({ onGo }: { readonly onGo: (part: Part) => void }) {
  const link = (part: Part, name: string) => (
    <Button look="quiet" size="small" className="text-muted-foreground" onClick={() => onGo(part)}>
      {name}
      <ArrowDownIcon aria-hidden className="size-3!" />
    </Button>
  );
  return (
    <nav aria-label="Further down" className="-my-2.5 -ms-2.25 flex flex-wrap">
      {link("rules", "Your rules for drawing")}
      {link("setup", "Before a run")}
    </nav>
  );
}

/**
 * The drawings a project can start from: ours, the project's own and the person's. After them stands
 * what its drawings and runs follow. The page opens at `part`, or at the top.
 */
export function TemplatesPage({
  projectId,
  part = null,
}: {
  readonly projectId: string;
  readonly part?: Part | null;
}) {
  const { goTo, ...headings } = useParts(part);
  const [changes, setChanges] = useState(0);
  const [making, setMaking] = useState<{ readonly startAt: Way | null } | null>(null);
  const [saved, setSaved] = useSavedNote(projectId);
  const reload = () => setChanges((now) => now + 1);
  const make = (startAt: Way | null) => {
    setSaved(null);
    setMaking({ startAt });
  };
  const keep = (name: string) => {
    setSaved(`Saved “${name}”.`);
    setMaking(null);
    reload();
  };
  return (
    <PageColumn>
      <Head onMake={make} />
      <LinksDown onGo={goTo} />
      {saved === null ? null : (
        <p role="status" className="text-sm font-medium wrap-anywhere">
          {saved}
        </p>
      )}
      {making ? (
        <TemplateMaker
          projectId={projectId}
          {...making}
          onClose={() => setMaking(null)}
          onSaved={keep}
        />
      ) : null}
      <List projectId={projectId} changes={changes} onChanged={reload} />
      <ProjectParts projectId={projectId} {...headings} />
    </PageColumn>
  );
}
