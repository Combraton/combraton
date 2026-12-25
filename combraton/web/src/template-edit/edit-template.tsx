// The page on which a person changes a template: its header, its drawing and the panel of a step.
import { checkWorkflow, type Problem, type Template } from "@combraton/drawing";
import {
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";

import { useCalls } from "../calls.ts";
import { wrongModels } from "../edit/checks.ts";
import { History } from "../edit/history.tsx";
import { StepForm } from "../edit/step-form.tsx";
import { type TemplatePlace, useHost } from "../host.ts";
import { Button, EmptyPlace, ProblemNote } from "../parts/index.ts";
import { wayTexts, wayTicks } from "../templates/kept.ts";
import { useAnswer } from "../use-answer.ts";
import { keepsWords } from "../work/keeps-words.ts";
import { changesOf, closeTemplate, isNewId, openTemplate } from "./open-templates.ts";
import { TemplateCanvas } from "./template-canvas.tsx";
import type { TemplateEdits, TemplateStore } from "./template-store.ts";
import { useSaveTemplate } from "./use-save-template.ts";

interface PageProps {
  readonly projectId: string;
  readonly place: TemplatePlace;
}

/** What the rules say of the template, with what only the server could find. */
const problemsOf = ({ mine: { workflow }, found }: TemplateEdits): readonly Problem[] => [
  ...checkWorkflow(workflow, "person").problems,
  ...wrongModels(found, workflow),
];

// What the last change of an open step did. Beside the drawing the bar has the way back.
function StepSaid({ edits, store }: { edits: TemplateEdits; store: TemplateStore }) {
  return (
    <div className="flex flex-wrap items-center gap-2 @min-[860px]/work:has-[p:empty]:-mb-4">
      <p
        role="status"
        aria-live={edits.typing ? "off" : "polite"}
        className="min-w-32 flex-1 text-sm font-medium"
      >
        {edits.said}
      </p>
      <div className="@min-[860px]/work:hidden">
        <History edits={{ ...edits, store }} />
      </div>
    </div>
  );
}

function Editor({ projectId, place, store }: PageProps & { readonly store: TemplateStore }) {
  const { openProject, LeaveGuard } = useHost();
  const edits = useSyncExternalStore(store.subscribe, store.read, store.read);
  const { id, stepId } = place;
  const forget = () => closeTemplate(projectId, id);
  const cancel = () => openProject(projectId, "templates");
  const saved = useSaveTemplate(projectId, store, () => {
    forget();
    // The words, the file or the ticks that it was made from have done their work.
    if (isNewId(id)) {
      wayTexts.forget(`${projectId} `);
      wayTicks.forget(`${projectId} `);
    }
    cancel();
  });
  const open = (next: string | null) => openProject(projectId, "templates", { id, stepId: next });
  const escape = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented || stepId === null) return;
    if (!keepsWords(event.currentTarget)) open(null);
  };
  const shared = { edits, store, problems: problemsOf(edits), onOpen: open };
  return (
    <div className="@container/work relative flex min-h-0 flex-1" onKeyDown={escape}>
      <LeaveGuard isUnsaved={() => changesOf(projectId, id) !== null} onLeave={forget} />
      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        <TemplateCanvas
          {...shared}
          id={`template ${projectId} ${id}`}
          saving={{ ...saved, cancel }}
          openId={stepId}
        />
      </main>
      {stepId === null ? null : (
        <StepForm
          {...{ ...shared, projectId, stepId }}
          drawing={edits.mine}
          saved={<StepSaid edits={edits} store={store} />}
          onClose={() => open(null)}
        />
      )}
    </div>
  );
}

function Gone({ projectId, children }: { readonly projectId: string; readonly children: string }) {
  const { openProject } = useHost();
  return (
    <EmptyPlace>
      <span className="flex flex-col items-center gap-3">
        {children}
        <Button onClick={() => openProject(projectId, "templates")}>See the templates</Button>
      </span>
    </EmptyPlace>
  );
}

// Opens what the server has, or goes on with what this window changed before.
function useOpened(projectId: string, template: Template | undefined, id: string) {
  const [store] = useState(() => {
    const mine = changesOf(projectId, id);
    return mine ?? (template ? openTemplate(projectId, template) : null);
  });
  useEffect(() => store?.compare(template ?? null), [store, template]);
  return store;
}

function Saved({ template, ...props }: PageProps & { readonly template: Template | undefined }) {
  const store = useOpened(props.projectId, template, props.place.id);
  if (store) return <Editor {...props} store={store} />;
  return <Gone projectId={props.projectId}>This template is no longer here.</Gone>;
}

// One that is saved comes from the list, as it is now.
function FromList(props: PageProps) {
  const { projectId, place } = props;
  const { listTemplates } = useCalls();
  const ask = useCallback(() => listTemplates({ projectId }), [listTemplates, projectId]);
  const [again, setAgain] = useState(0);
  const { value, problem } = useAnswer(ask, String(again));
  if (value) {
    return (
      <Saved {...props} template={value.templates.find((one) => one.templateId === place.id)} />
    );
  }
  if (problem === null) return <EmptyPlace>Loading the template…</EmptyPlace>;
  return (
    <div className="p-3">
      <ProblemNote problem={problem}>
        <Button size="small" onClick={() => setAgain(again + 1)}>
          Try again
        </Button>
      </ProblemNote>
    </div>
  );
}

function NewOne(props: PageProps) {
  const [store] = useState(() => changesOf(props.projectId, props.place.id));
  if (store) return <Editor {...props} store={store} />;
  return (
    <Gone projectId={props.projectId}>
      This template was never saved, and this window does not have it.
    </Gone>
  );
}

function Header({ projectId }: { readonly projectId: string }) {
  const { PageHeader, projectName, openProject } = useHost();
  const link = (page: "memory" | "templates", name: string): ReactNode => (
    <Button look="quiet" size="small" onClick={() => openProject(projectId, page)}>
      {name}
    </Button>
  );
  return (
    <PageHeader>
      <div className="flex min-w-0 flex-1 basis-60 items-center text-sm">
        <span className="truncate text-muted-foreground">{projectName(projectId)}</span>
        <span aria-hidden className="mx-2.25 text-line-strong">
          /
        </span>
        <h1 className="shrink-0 font-bold">Edit template</h1>
      </div>
      <nav aria-label="This project" className="-ms-2.5 flex items-center gap-1">
        {link("memory", "Memory")}
        {link("templates", "Templates")}
      </nav>
    </PageHeader>
  );
}

/** One template of a project, or a new one that is not saved yet, on the canvas. */
export function EditTemplate(props: PageProps) {
  const { projectId, place } = props;
  const Opens = isNewId(place.id) ? NewOne : FromList;
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background text-foreground">
      <Header projectId={projectId} />
      <Opens key={`${projectId} ${place.id}`} {...props} />
    </div>
  );
}
