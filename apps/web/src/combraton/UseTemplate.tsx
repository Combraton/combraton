import type { ScopedProjectRef } from "@combraton-base/contracts";
import type { Template } from "@combraton/drawing";
import { UseDialog } from "@combraton/web/use-template";

import { CombratonScreens } from "./host";

/** Asks what a template needs and gets its drawing, over whatever page is on the screen. */
export default function UseTemplate({
  project: { environmentId, projectId },
  template,
  onClose,
}: {
  readonly project: ScopedProjectRef;
  readonly template: Template;
  readonly onClose: () => void;
}) {
  return (
    <CombratonScreens environmentId={environmentId}>
      <UseDialog {...{ projectId, template, onClose }} />
    </CombratonScreens>
  );
}
