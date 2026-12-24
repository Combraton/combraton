import { Button, Dialog, EmptyPlace } from "../parts/index.ts";

/** The one question before the first run in a project: how to make its new folder ready. */
export function SetupQuestion({
  onClose,
}: {
  readonly projectId: string;
  /** The answer is saved. The run starts now. */
  readonly onDone: () => void;
  readonly onClose: () => void;
}) {
  return (
    <Dialog title="Before the first run" onClose={onClose}>
      <EmptyPlace>The question about this project comes here.</EmptyPlace>
      <Button onClick={onClose}>Not now</Button>
    </Dialog>
  );
}
