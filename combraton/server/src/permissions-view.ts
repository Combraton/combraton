// What the page and the receipt say about commands that the person allowed for a run.
import type { AllowedByItself, OpenRequest, RunView } from "@combraton/drawing/views";
import {
  allowedForRun,
  looksTheSame,
  type NumberedRunEvent,
  type RunEvent,
} from "@combraton/runner";

import type { Progress } from "./progress.ts";
import type { RunRecord } from "./records.ts";

type Folder = RunRecord["folder"];

/** A folder from the folder of the run on: "." for that one, and its whole path outside of it. */
export function shortFolder(ofRun: Folder, folder: string): string {
  if (ofRun === null || !folder.startsWith(ofRun)) return folder;
  if (folder === ofRun) return ".";
  // Else it is only a folder whose name begins in the same way.
  return /^[/\\]./.test(folder.slice(ofRun.length)) ? folder.slice(ofRun.length + 1) : folder;
}

type PermissionAsked = Extract<RunEvent, { readonly type: "permissionAsked" }>;

/** A permission as the page shows it, still with the whole path of its folder. */
export function permissionOf(event: PermissionAsked): OpenRequest {
  const { type: _type, appClosed: _appClosed, wholeCommand, ...asked } = event;
  const request = { kind: "permission", ...asked } as const;
  if (wholeCommand === undefined) return request;
  // The text of a whole command holds nothing but the command and its folder.
  const { command, folder } = wholeCommand;
  return { ...request, detail: command, folder, canAllowForRun: true };
}

/** The open requests, each with its folder in short. */
export const requestsOf = ({ requests }: Progress, ofRun: Folder): readonly OpenRequest[] =>
  requests.map((request) =>
    request.kind === "permission" && request.folder !== undefined
      ? { ...request, folder: shortFolder(ofRun, request.folder) }
      : request,
  );

/** What the person allowed for the run, and what the app allowed because of it. */
export function permissionsOf(
  { state, allowedByItself }: Progress,
  events: readonly NumberedRunEvent[],
  ofRun: Folder,
): Pick<RunView, "allowedForRun" | "allowedByItself"> {
  const all = state === "running" ? allowedForRun(events) : [];
  // One that was allowed with a reason and without one is one line for the person.
  const now = all.filter(
    ({ wholeCommand }, index) =>
      all.findIndex((one) => looksTheSame(one.wholeCommand, wholeCommand)) === index,
  );
  const byItself: AllowedByItself[] = [];
  for (const { stepId, command, folder, at } of allowedByItself) {
    const what = { command, folder };
    const index = byItself.findIndex((one) => one.stepId === stepId && looksTheSame(one, what));
    const before = byItself[index];
    if (before === undefined) byItself.push({ stepId, ...what, at: [at] });
    else byItself[index] = { ...before, at: [...before.at, at] };
  }
  const short = <One extends { readonly folder: string }>(one: One): One => ({
    ...one,
    folder: shortFolder(ofRun, one.folder),
  });
  return {
    ...(now.length > 0 && {
      allowedForRun: now.map(({ requestId, stepId, wholeCommand: { command, folder } }) =>
        short({ requestId, stepId, command, folder }),
      ),
    }),
    ...(byItself.length > 0 && { allowedByItself: byItself.map(short) }),
  };
}
