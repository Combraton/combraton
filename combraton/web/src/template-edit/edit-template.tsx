// The page on which a person changes a template: its header, its drawing and the panel of a step.
import { checkWorkflow, type Problem } from "@combraton/drawing";
import type { CallAnswer } from "@combraton/drawing/views";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import { useCalls } from "../calls.ts";
import { wrongModels } from "../edit/checks.ts";
import { History } from "../edit/history.tsx";
import { StepForm } from "../edit/step-form.tsx";
import { type TemplatePlace, useHost } from "../host.ts";
import { Button, EmptyPlace, ProblemNote } from "../parts/index.ts";
import { type ListBeside, ProjectFrame } from "../project/project-frame.tsx";
import { wayTexts, wayTicks } from "../templates/kept.ts";
import { useAnswer } from "../use-answer.ts";
import { unsavedMark } from "../work/keeps-words.ts";
import { changesOf, closeTemplate, isNewId, openTemplate } from "./open-templates.ts";
import { TemplateCanvas } from "./template-canvas.tsx";
import type { TemplateEdits, TemplateStore } from "./template-store.ts";
import { useSaveTemplate } from "./use-save-template.ts";

const ground = "flex min-h-0 min-w-0 flex-1 flex-col";

interface PageProps {
  readonly projectId: string;
  readonly place: TemplatePlace;
  /** What waits. While it is open it has the place of a step's panel. */
  readonly list: ListBeside;
}

/** What the rules say of the template, with what only the server could find. */
const problemsOf = ({ mine: { workflow }, found }: TemplateEdits): readonly Problem[] => [
  ...checkWorkflow(workflow, "person").problems,
  ...wrongModels(found, workflow),
];

// What the last change of an open step did. Beside the drawing the bar has the way back.
function StepSaid({ edits, store }: { edits: TemplateEdits; store: TemplateStore }) {
  return (
    <div className="flex flex-wrap items-center gap-2 @min-beside/work:has-[p:empty]:-mb-4">
      <p
        role="status"
        aria-live={edits.typing ? "off" : "polite"}
        className="min-w-32 flex-1 text-sm font-medium"
      >
        {edits.said}
      </p>
      <div className="@min-beside/work:hidden">
        <History edits={{ ...edits, store }} />
      </div>
    </div>
  );
}

function Editor({ projectId, place, list, store }: PageProps & { readonly store: TemplateStore }) {
  const { openProject, leaveTemplate, LeaveGuard } = useHost();
  const edits = useSyncExternalStore(store.subscribe, store.read, store.read);
  const holdsMore = useSyncExternalStore(store.subscribe, store.isUnsaved, store.isUnsaved);
  const { id, stepId } = place;
  const forget = () => closeTemplate(projectId, id);
  const cancel = () => leaveTemplate(projectId);
  // For the moment of the question. While it is drawn, `holdsMore` says it, which tells its changes.
  const isUnsaved = () => changesOf(projectId, id) !== null;
  const saved = useSaveTemplate(projectId, store, () => {
    forget();
    // The words, the file or the ticks that it was made from have done their work.
    if (isNewId(id)) {
      wayTexts.forget(`${projectId} `);
      wayTicks.forget(`${projectId} `);
    }
    cancel();
  });
  const open = (next: string | null) => {
    list.close();
    openProject(projectId, "templates", { id, stepId: next });
  };
  const shared = { edits, store, problems: problemsOf(edits), onOpen: open };
  return (
    <>
      <LeaveGuard isUnsaved={isUnsaved} isSaving={saved.busy} onLeave={forget} />
      <main {...unsavedMark(holdsMore)} className={ground}>
        <TemplateCanvas
          {...shared}
          projectId={projectId}
          id={`template ${projectId} ${id}`}
          saving={{ ...saved, cancel }}
          openId={stepId}
        />
      </main>
      {stepId === null ? null : (
        // It stays as it is behind the list, with what is typed in it.
        <div hidden={list.isOpen} className="contents">
          <StepForm
            {...{ ...shared, projectId, stepId }}
            workId={null}
            drawing={edits.mine}
            saved={<StepSaid edits={edits} store={store} />}
            onClose={() => open(null)}
          />
        </div>
      )}
    </>
  );
}

function Gone({ projectId, children }: { readonly projectId: string; readonly children: string }) {
  const { leaveTemplate } = useHost();
  return (
    <main className={ground}>
      <EmptyPlace>
        <span className="flex flex-col items-center gap-3">
          {children}
          <Button onClick={() => leaveTemplate(projectId)}>See the templates</Button>
        </span>
      </EmptyPlace>
    </main>
  );
}

// Opens what the server has, or goes on with what this window changed before.
function Saved({ found, ...props }: PageProps & { readonly found: CallAnswer<"listTemplates"> }) {
  const { projectId, place } = props;
  const [store] = useState(() => {
    const template = found.templates.find(({ templateId }) => templateId === place.id);
    return changesOf(projectId, place.id) ?? (template ? openTemplate(projectId, template) : null);
  });
  useEffect(() => store?.compare(found), [store, found]);
  if (store) return <Editor {...props} store={store} />;
  const fault = found.broken.find(({ file }) => file === place.id);
  const why = fault
    ? `The file of this template cannot be read. ${fault.text}`
    : "This template is no longer here.";
  return <Gone projectId={projectId}>{why}</Gone>;
}

// One that is saved comes from the list, as it is now.
function FromList(props: PageProps) {
  const { projectId } = props;
  const { listTemplates } = useCalls();
  const ask = useCallback(() => listTemplates({ projectId }), [listTemplates, projectId]);
  const [again, setAgain] = useState(0);
  const { value, problem } = useAnswer(ask, String(again));
  if (value) return <Saved {...props} found={value} />;
  return (
    <main className={ground}>
      {problem === null ? (
        <EmptyPlace>Loading the template…</EmptyPlace>
      ) : (
        <div className="p-3">
          <ProblemNote problem={problem}>
            <Button size="small" onClick={() => setAgain(again + 1)}>
              Try again
            </Button>
          </ProblemNote>
        </div>
      )}
    </main>
  );
}

function NewOne(props: PageProps) {
  const [store] = useState(() => changesOf(props.projectId, props.place.id));
  if (store) return <Editor {...props} store={store} />;
  return (
    <Gone projectId={props.projectId}>It is saved, or this window does not have it any more.</Gone>
  );
}

/** One template of a project, or a new one that is not saved yet, on the canvas. */
export function EditTemplate({ projectId, place }: Omit<PageProps, "list">) {
  const { openProject } = useHost();
  const { id, stepId } = place;
  const closeStep = () => openProject(projectId, "templates", { id, stepId: null });
  const Opens = isNewId(id) ? NewOne : FromList;
  return (
    <ProjectFrame
      projectId={projectId}
      name="Edit template"
      inTemplate
      closePanel={stepId === null ? null : closeStep}
    >
      {(list) => <Opens key={`${projectId} ${id}`} {...{ projectId, place, list }} />}
    </ProjectFrame>
  );
}
