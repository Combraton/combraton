import { Button } from "../parts/button.tsx";
import { Dialog } from "../parts/dialog.tsx";

/** Asked once when the person goes elsewhere and something would be lost. */
export function LeaveQuestion({
  onStay,
  onLeave,
}: {
  readonly onStay: () => void;
  readonly onLeave: () => void;
}) {
  return (
    <Dialog title="Leave without saving?" onClose={onStay}>
      <p className="text-sm">Your changes to this template would be lost.</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={onStay}>Stay here</Button>
        <Button look="danger" onClick={onLeave}>
          Leave without saving
        </Button>
      </div>
    </Dialog>
  );
}
