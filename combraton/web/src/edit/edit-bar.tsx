import type { WorkView } from "@combraton/drawing/views";

import { EmptyPlace } from "../parts/index.ts";

/** Over a drawing that has not run yet: change it by hand or in words, and see its problems. */
export function EditBar(_props: { readonly work: WorkView }) {
  return <EmptyPlace>The tools to change the drawing come here.</EmptyPlace>;
}
