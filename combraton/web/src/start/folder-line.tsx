import { FolderIcon } from "lucide-react";

import { WholeName } from "../parts/whole-name.tsx";

/** Says over the message box of a new chat in which folder the agents will work. */
export function FolderLine({
  folder,
  onChange,
}: {
  readonly folder: string;
  readonly onChange: () => void;
}) {
  return (
    <p className="mt-2 flex h-6 w-full min-w-0 items-center justify-center gap-1.5 text-sm text-muted-foreground">
      <FolderIcon aria-hidden className="size-3.5 shrink-0" />
      <WholeName name={folder}>
        <span className="min-w-0 truncate">{folder}</span>
      </WholeName>
      <button
        type="button"
        aria-label="Change the folder"
        onClick={onChange}
        className="pointer-events-auto shrink-0 cursor-pointer rounded-sm px-1 font-medium text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
      >
        Change
      </button>
    </p>
  );
}
