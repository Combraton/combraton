import { useHost } from "../host.ts";
import { placeOfChat } from "../log/log-steps.ts";
import { useWork } from "../use-work.ts";
import { NeedsYou } from "./needs-you.tsx";

export { NarrowPanelRoom } from "../work/side-panel.tsx";

interface OnChatProps {
  readonly chatId: string;
  readonly onClose: () => void;
}

// What this step waits for comes first, as on its drawing.
function OnStepChat({ workId, chatId, onClose }: OnChatProps & { readonly workId: string }) {
  const { openWork } = useHost();
  const work = useWork(workId).state;
  return (
    <NeedsYou
      work={work}
      runId={(work && placeOfChat(work, chatId)?.run.runId) ?? null}
      onPlace={(place) => openWork(workId, place)}
      onClose={onClose}
    />
  );
}

/** The list of all that waits, over the page of a chat. `workId` is the work the chat is a step of. */
export function NeedsYouOnChat({
  workId,
  ...props
}: OnChatProps & { readonly workId: string | null }) {
  if (workId !== null) return <OnStepChat workId={workId} {...props} />;
  // Without a work of its own, a click on a step always goes to that of the request.
  return <NeedsYou work={null} runId={null} onPlace={() => undefined} onClose={props.onClose} />;
}
