import { cn } from "~/lib/utils";

import { CommandBlock } from "./CommandBlock";

/**
 * The command to run on another computer. Combraton has no releases yet, so no install command
 * is shown: the only one there is would install T3 Code.
 */
export function InstallT3Commands({
  command,
  className,
}: {
  readonly command: string;
  readonly className?: string;
}) {
  return (
    <div className={cn("space-y-2", className)}>
      <CommandBlock command={command} />
    </div>
  );
}
