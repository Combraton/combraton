import { Button } from "../parts/button.tsx";
import { Dialog } from "../parts/dialog.tsx";

/** Asked once when the person goes elsewhere and something would be lost. */
export function LeaveQuestion({
  isSaving,
  onStay,
  onLeave,
}: {
  /** It is on its way to the server, which nobody can stop. */
  readonly isSaving: boolean;
  readonly onStay: () => void;
  readonly onLeave: () => void;
}) {
  return (
    <Dialog
      title={isSaving ? "Leave while it is being saved?" : "Leave without saving?"}
      onClose={onStay}
    >
      <p className="text-sm">
        {isSaving
          ? "This template may be saved even if you leave now. What you changed after you pressed Save would be lost."
          : "Your changes to this template would be lost."}
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={onStay}>Stay here</Button>
        <Button look="danger" onClick={onLeave}>
          {isSaving ? "Leave now" : "Leave without saving"}
        </Button>
      </div>
    </Dialog>
  );
}
