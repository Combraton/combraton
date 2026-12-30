// What a person says yes to with a schedule, and in sentences what is different from it later. The page
// of the next yes and the reason of a pause both take their words from here.
import { describeChanges, type Workflow } from "@combraton/drawing";
import type { AgreedTo, ProjectSetup } from "@combraton/drawing/views";
import * as Equal from "effect/Equal";

import { folderMoved } from "./project-setup.ts";
import type { ScheduleRecord } from "./schedule-records.ts";

interface ToRun extends Pick<AgreedTo, "version" | "folder" | "goal"> {
  readonly workflow: Workflow;
  readonly setup: ProjectSetup | null;
}

/** All that a run of this drawing starts on the computer without a question, and where. */
export const agreementOf = ({ version, folder, goal, workflow, setup }: ToRun): AgreedTo => {
  const prepare = setup?.prepareCommand ?? null;
  return {
    version,
    folder,
    commands: [
      ...(prepare === null ? [] : [{ stepId: null, command: prepare }]),
      ...workflow.steps.flatMap((step) =>
        step.kind === "check" ? [{ stepId: step.id, command: step.command }] : [],
      ),
    ],
    copyFiles: setup?.copyFiles ?? [],
    ...(goal !== undefined && { goal }),
  };
};

/** What gets a new folder ready, as the person said yes to it. */
export const setupIn = ({ commands, copyFiles }: AgreedTo): ProjectSetup => ({
  prepareCommand: commands.find(({ stepId }) => stepId === null)?.command ?? null,
  copyFiles,
});

/** What is said of a drawing that is another one by its number only. */
export const changedBack = "The drawing was changed, and changed back.";

function drawingChanges(before: Workflow, now: Workflow): readonly string[] {
  if (Equal.equals(before, now)) return [changedBack];
  const said = describeChanges(before, now);
  // Never silent: the person has said yes to another drawing.
  return said.length > 0
    ? said
    : ["In the drawing only the order of the list is different, or a space in a text."];
}

/** What is different in where a new folder comes from and in how it gets ready, each in a sentence. */
export function setupChanges(agreed: AgreedTo, now: AgreedTo): readonly string[] {
  const command = setupIn(now).prepareCommand;
  return [
    ...(now.folder === agreed.folder ? [] : [folderMoved]),
    ...(command === setupIn(agreed).prepareCommand
      ? []
      : [
          command === null
            ? "No command gets a new folder ready any more."
            : `The command that gets a new folder ready is “${command}” now.`,
        ]),
    ...(Equal.equals(now.copyFiles, agreed.copyFiles)
      ? []
      : ["Other ignored files are copied into a new folder now."]),
  ];
}

/** All that is different since the last yes, each in a sentence. Empty when nothing is. */
export const changesSince = (
  { agreed, workflow: before }: Pick<ScheduleRecord, "agreed" | "workflow">,
  { agree, workflow }: { readonly agree: AgreedTo; readonly workflow: Workflow },
): readonly string[] => [
  ...(agree.version === agreed.version ? [] : drawingChanges(before, workflow)),
  ...(agree.goal === agreed.goal ? [] : ["The goal that its agents get is another one now."]),
  ...setupChanges(agreed, agree),
];
