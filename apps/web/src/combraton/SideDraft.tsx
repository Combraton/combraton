// An unsent chat in the sidebar by project, with the same shape as the rows of chats and work.
import type { EnvironmentId } from "@combraton-base/contracts";
import { SideLine, sideNameLook } from "@combraton/web";
import { useGT } from "gt-react";
import { SquarePenIcon } from "lucide-react";
import type { ReactNode } from "react";

import { markdownProseDirection } from "../textDirection";
import { useComputerName } from "./sideRowParts";

/** The inside of an unsent chat's row: its sign, its first words, and that nobody has it yet. */
export function SideDraft({
  name,
  place,
  environmentId,
  children,
}: {
  readonly name: string;
  readonly place: string | null;
  readonly environmentId: EnvironmentId;
  /** What lies over the end of the first line, so that the name keeps its whole width. */
  readonly children: ReactNode;
}) {
  const gt = useGT();
  const computer = useComputerName(environmentId);
  return (
    <div className="grid grid-cols-[1.125rem_minmax(0,1fr)] gap-x-2 px-2 py-1.5">
      <span
        aria-hidden
        className="mt-px flex size-4.5 items-center justify-center rounded-sm bg-warning/12 text-warning-foreground"
      >
        <SquarePenIcon className="size-3" />
      </span>
      <span className={`${sideNameLook} text-start`} dir={markdownProseDirection(name)}>
        {name}
      </span>
      <span className="absolute end-1.5 top-1">{children}</span>
      <div className="col-start-2 min-w-0">
        <SideLine state={gt`Unsent draft`} words={[place, computer]} />
      </div>
    </div>
  );
}
