// The programs of the person's computer, as the app hands them to our screens.
import type { OpenWhere } from "@combraton/drawing/views";

/**
 * Why no program can open: the page is on another computer, the person may not start one from here,
 * there is none, or the page does not know it yet.
 */
export type NoEditors = "away" | "notAllowed" | "noneFound" | "notKnown";

/** The programs of this computer that can show a file. An answer is rejected with a `CallError`. */
export interface Editors {
  /** At least one. The one that shows folders, such as the Finder, only points at a file. */
  readonly ready: readonly { readonly id: string; readonly name: string }[];
  /** The one that the person chose last, anywhere in the app. */
  readonly chosen: string;
  readonly choose: (id: string) => void;
  /** Shows a file at a line, in the chosen program or in this one. `path` is as `runFiles` gives it. */
  readonly open: (file: {
    readonly where: OpenWhere;
    readonly path: string;
    readonly line: number | null;
    readonly program?: string;
  }) => Promise<void>;
  /** The whole folder of a run or of a project. */
  readonly openFolder: (folder: {
    readonly where: OpenWhere;
    readonly program?: string;
  }) => Promise<void>;
}
