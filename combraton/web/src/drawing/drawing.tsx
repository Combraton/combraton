import { EmptyPlace } from "../parts/index.ts";
import type { WorkScreenProps } from "../work/work-screen-props.ts";

/** The drawing: the story, the cards with their arrows, and Run. */
export function Drawing(
  _props: WorkScreenProps & {
    /** Run was pressed and the server has not answered yet. */
    readonly starting: boolean;
    /** Starts the drawing. Problems and the setup question are shown around the drawing. */
    readonly onRun: () => void;
  },
) {
  return <EmptyPlace>The drawing comes here.</EmptyPlace>;
}
