// The files that a run gave: those it changed in the project, and those outside that an agent told of.
import { capital, keysHidden, toldNotChecked } from "@combraton/drawing";
import type { RunFile, RunFiles, RunResult, ToldFileView } from "@combraton/drawing/views";
import { FileIcon, FolderIcon } from "lucide-react";
import type { ReactNode } from "react";

import { opensAt } from "../files/changes-tab.tsx";
import { linesLong, linesShort, many, nameAndFolder, noNumbers } from "../files/file-words.ts";
import { OpenFile } from "../files/open-in.tsx";
import { Button } from "../parts/button.tsx";
import { toldAbout } from "./result-words.ts";

// So many files stand here. All of them are on the tab "Changes".
const most = 10;

function Group({
  title,
  beside,
  children,
}: {
  readonly title: string;
  readonly beside?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <section aria-label={title} className="flex flex-col gap-px">
      <h3 className="flex flex-wrap items-baseline gap-x-2 pt-0.5 text-[0.8125rem] font-semibold">
        {title}
        {beside ? (
          <span className="text-xs font-normal text-muted-foreground">{beside}</span>
        ) : null}
      </h3>
      {children}
    </section>
  );
}

function Row({
  path,
  isFolder = false,
  mark = null,
  about = "",
  children,
}: {
  readonly path: string;
  readonly isFolder?: boolean;
  /** What happened to the file, behind its folder. */
  readonly mark?: string | null;
  /** Stands on a line of its own. */
  readonly about?: string;
  readonly children: ReactNode;
}) {
  const { name, folder } = nameAndFolder(keysHidden(path));
  const Icon = isFolder ? FolderIcon : FileIcon;
  return (
    <li className="flex min-h-7 flex-wrap items-center gap-x-2">
      <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
        <span className="max-w-full truncate text-[0.84375rem] font-semibold">{name}</span>{" "}
        <span className="max-w-full truncate text-xs text-muted-foreground">
          {[folder, mark].filter(Boolean).join(" · ")}
        </span>
      </span>
      {children}
      {about === "" ? null : (
        <span className="basis-full ps-5.5 pb-1 text-[0.8125rem] wrap-anywhere text-muted-foreground">
          {about}
        </span>
      )}
    </li>
  );
}

const marks = { added: "new", removed: "deleted", renamed: "renamed", changed: null } as const;

function Changed({ files, file }: { readonly files: RunFiles; readonly file: RunFile }) {
  const at = opensAt(files, file);
  return (
    <Row path={file.path} mark={marks[file.how]}>
      <span className="shrink-0 font-mono text-xs text-soft">
        <span aria-hidden>{noNumbers(file) ?? linesShort(file)}</span>
        <span className="sr-only">{noNumbers(file) ?? linesLong(file)}</span>
      </span>
      {typeof at === "string" ? null : (
        <OpenFile where={at} path={file.path} name={file.path} line={null} isShort />
      )}
    </Row>
  );
}

/** The files that are different in the project's folder, by the same count as the tab "Changes". */
export function ProjectFiles({
  files,
  onAll,
}: {
  readonly files: RunFiles;
  readonly onAll: () => void;
}) {
  const { count, added, removed } = files;
  const more = count - Math.min(most, files.files.length);
  // Few files show their own numbers side by side, so a sum would be one thing more to read.
  const sum = count > 3 ? linesShort({ added, removed }) : "";
  return (
    <Group title={`${many(count, "file")} changed in the project`} beside={sum}>
      <ul>
        {files.files.slice(0, most).map((file) => (
          <Changed key={file.path} {...{ files, file }} />
        ))}
      </ul>
      {more > 0 ? (
        <Button size="small" className="mt-1 self-start" onClick={onAll}>
          And {many(more, "more file")}
        </Button>
      ) : null}
    </Group>
  );
}

// Only what is there and what a program can show has a button. A link can lead anywhere.
const canOpen = ({ state, kind }: ToldFileView) =>
  state === "there" && (kind === "file" || kind === "folder");

/** The files outside of the project. That an agent made them is only what the agent says. */
export function ToldFiles({ result: { runId, files } }: { readonly result: RunResult }) {
  if (files.length === 0) return null;
  return (
    <Group
      title={`${many(files.length, "file")} outside the project`}
      beside={capital(toldNotChecked)}
    >
      <ul>
        {files.map((file) => (
          <Row
            key={file.path}
            path={file.path}
            isFolder={file.kind === "folder"}
            about={toldAbout(file)}
          >
            {canOpen(file) ? (
              <OpenFile
                where={{ kind: "told", runId }}
                path={file.path}
                name={file.path}
                line={null}
                isShort
              />
            ) : null}
          </Row>
        ))}
      </ul>
    </Group>
  );
}
