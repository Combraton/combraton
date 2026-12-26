// What every page of a project has: the top line, the way back, and beside the page what waits.
import { ArrowLeftIcon } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";

import { type ProjectPage, useHost } from "../host.ts";
import { PageKeys } from "../keys/page-keys.tsx";
import { NeedsYou } from "../needs-you/needs-you.tsx";
import { Button } from "../parts/button.tsx";
import { PageLinks } from "../work/page-links.tsx";
import { ProjectLink } from "../work/project-link.tsx";
import { useEscape } from "../work/use-escape.ts";
import { useKeyboardBack } from "../work/use-keyboard-back.ts";

// The way back, the project, and the page in it. As high as the line above a drawing. With large
// letters on a phone only the page is named.
function Where({ projectId, name }: { readonly projectId: string | null; readonly name: string }) {
  const { back } = useHost();
  return (
    <div className="@container flex min-h-8.5 min-w-0 flex-1 basis-80 items-center text-sm">
      <Button look="quiet" size="icon" aria-label="Back" className="-ms-1.5 me-1" onClick={back}>
        <ArrowLeftIcon aria-hidden />
      </Button>
      {projectId === null ? null : (
        <>
          <ProjectLink projectId={projectId} className="@max-[13rem]:hidden" />
          <span aria-hidden className="mx-2.25 text-line-strong @max-[13rem]:hidden">
            /
          </span>
        </>
      )}
      <h1 className={projectId === null ? "min-w-0 truncate font-bold" : "shrink-0 font-bold"}>
        {name}
      </h1>
    </div>
  );
}

/** The list of what waits, as the page beside it sees it. */
export interface ListBeside {
  readonly isOpen: boolean;
  readonly close: () => void;
}

/** A page of a project with its top line. "Needs you" opens beside the page, as on a chat. */
export function ProjectFrame({
  projectId,
  name,
  page = null,
  inTemplate = false,
  closePanel = null,
  children,
}: {
  /** `null` on the page of all projects, which is of none. */
  readonly projectId: string | null;
  /** What the page is called in the top line. The page of all work is called as its project. */
  readonly name: string;
  /** The page whose link is lit. */
  readonly page?: ProjectPage | null;
  /** It is one of the templates. */
  readonly inTemplate?: boolean;
  /** Closes the panel that the page itself has open. */
  readonly closePanel?: (() => void) | null;
  readonly children: (list: ListBeside) => ReactNode;
}) {
  const { PageHeader, back } = useHost();
  const [isOpen, setOpen] = useState(false);
  const close = () => setOpen(false);
  const box = useRef<HTMLDivElement>(null);
  useKeyboardBack(isOpen ? "needsYou" : null);
  useEscape(box, isOpen ? close : closePanel, back);
  return (
    <PageKeys>
      <div className="flex min-h-0 flex-1 flex-col bg-background text-foreground">
        <PageHeader>
          <Where projectId={page === "work" ? null : projectId} name={name} />
          <PageLinks
            {...{ projectId, page, inTemplate }}
            needsYou={isOpen}
            onNeedsYou={() => setOpen(!isOpen)}
            className="flex-wrap"
          />
        </PageHeader>
        <div ref={box} className="@container/work relative flex min-h-0 flex-1">
          {children({ isOpen, close })}
          {isOpen ? (
            <NeedsYou work={null} runId={null} onPlace={() => undefined} onClose={close} />
          ) : null}
        </div>
      </div>
    </PageKeys>
  );
}
