import { FolderIcon, FolderPlusIcon } from "lucide-react";
import type { ReactNode } from "react";

import { roomOverMessage } from "./start-head.tsx";

/** A project to choose, with the folder that it lies in. */
export interface FolderToChoose {
  readonly key: string;
  readonly name: string;
  readonly folder: string;
}

function Row({
  icon,
  onClick,
  children,
}: {
  readonly icon: ReactNode;
  readonly onClick: () => void;
  readonly children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground"
    >
      {icon}
      {children}
    </button>
  );
}

/**
 * Stands above the message box in the place of the ways to a drawing while a chat without a project
 * has Workflow chosen: a workflow needs the folder of one.
 */
export function ChooseFolder({
  folders,
  wordsStay,
  onChoose,
  onOther,
}: {
  readonly folders: readonly FolderToChoose[];
  /** A folder lies on another computer, and the words of this chat cannot go there. */
  readonly wordsStay: boolean;
  readonly onChoose: (key: string) => void;
  /** Lets the person open a folder that is no project yet. */
  readonly onOther: () => void;
}) {
  return (
    <section
      aria-label="New workflow"
      className={`flex flex-col gap-1.5 rounded-t-2xl border border-b-0 border-(--box-edge,var(--border)) bg-card p-3.5 pb-1.5 text-card-foreground ${roomOverMessage}`}
    >
      <p className="text-[0.8125rem]">
        <b className="font-semibold">Which folder is it for?</b>{" "}
        <span className="text-muted-foreground">
          A workflow needs a project.{" "}
          {wordsStay
            ? "What you wrote has a pasted secret in it, so it does not go to another computer."
            : "What you wrote comes along."}
        </span>
      </p>
      <div role="group" aria-label="Folders" className="-mx-1 flex min-h-0 flex-col">
        <ul className="min-h-0 overflow-y-auto">
          {folders.map(({ key, name, folder }) => (
            <li key={key}>
              <Row icon={<FolderIcon aria-hidden />} onClick={() => onChoose(key)}>
                <span className="max-w-1/2 shrink-0 truncate font-medium">{name}</span>
                <span className="min-w-0 truncate text-[0.8125rem] text-muted-foreground">
                  {folder}
                </span>
              </Row>
            </li>
          ))}
        </ul>
        <Row icon={<FolderPlusIcon aria-hidden />} onClick={onOther}>
          Open another folder
        </Row>
      </div>
    </section>
  );
}
