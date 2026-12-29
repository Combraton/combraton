// What the app needs to draw the changed files of a step with room for comments on their lines.
import type { StepDetails } from "@combraton/drawing/views";
import type { ReactNode } from "react";

/** The changed files of a step on whose lines the person can comment. */
export interface LineCommentsProps {
  /** The chat whose next message takes the comments along. */
  readonly chatId: string;
  /** The step in its run, from `stepInRun`. It stays when the step gets another chat. */
  readonly step: string;
  /** All files of the change, or none while nobody can say what is in it. */
  readonly files: StepDetails["changedFiles"];
  /** False when no message can be sent any more. What was typed before still stands there then. */
  readonly canSend: boolean;
  /** The button that opens one of the files in a program, where that is possible. */
  readonly renderOpen?: ((file: StepDetails["changedFiles"][number]) => ReactNode) | undefined;
  /** Shows one of these files as a picture. `null` for every other file. */
  readonly renderPicture?:
    | ((file: StepDetails["changedFiles"][number], files: StepDetails["changedFiles"]) => ReactNode)
    | undefined;
  /** Opens the chat with that message. */
  readonly onChat: () => void;
  /** Stands here instead when there is no line to comment on, or nobody to send it to. */
  readonly children: ReactNode;
}
