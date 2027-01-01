import { cn } from "~/lib/utils";

import { CommandBlock } from "./CommandBlock";

/**
 * The command to run on another computer. Our releases hold only the Mac app, so no install command
 * is shown: the only one there is would install upstream's app.
 */
export function InstallCombratonCommands({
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
