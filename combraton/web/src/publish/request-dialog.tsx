// "Open a pull request": the only button of ours that sends something of a run off this computer. It
// shows all of it first.
import type { PullRequest, ToPullRequest } from "@combraton/drawing/views";
import { useCallback, useState } from "react";

import { useCalls } from "../calls.ts";
import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { Dialog } from "../parts/dialog.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { Reading } from "../receipt/reading.tsx";
import { type Asking, useAsking, useLook } from "../receipt/use-asking.ts";
import { descriptionFrom, titleFrom } from "./description.ts";
import type { PublishProps } from "./keep-dialog.tsx";
import { RequestQuestion, type RequestWords } from "./request-question.tsx";

/** One that is there, and whether this click made it. */
function OpenedNote({
  request: { url, number },
  isNew,
  onClose,
}: {
  readonly request: PullRequest;
  readonly isNew: boolean;
  readonly onClose: () => void;
}) {
  // The address comes from the service, so it is a link only when it is one of the web.
  const isWeb = /^https?:\/\//i.test(url);
  return (
    <>
      <p role="status" className="text-sm">
        {isNew
          ? `Pull request #${number} is open.`
          : `There is a pull request for this already, #${number}. Nothing was sent.`}
      </p>
      {isWeb ? (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="rounded-sm text-sm font-medium wrap-anywhere underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {url}
        </a>
      ) : (
        <p className="text-sm wrap-anywhere">{url}</p>
      )}
      <div className="flex justify-end">
        <Button onClick={onClose}>Close</Button>
      </div>
    </>
  );
}

interface RequestProps extends PublishProps {
  /** What the person typed. It stays when the question is read or opened again. */
  readonly typed: Partial<RequestWords>;
  readonly onTyped: (typed: Partial<RequestWords>) => void;
}

function Look({
  title,
  fromChat,
  run,
  receipt,
  asking,
  typed,
  onTyped,
  onOpen,
  onClose,
}: RequestProps & {
  readonly asking: Asking;
  readonly onOpen: (found: ToPullRequest, words: RequestWords, uncommittedToo: boolean) => void;
}) {
  const { toPullRequest } = useCalls();
  const home = useHost().homeFolder;
  const { runId } = run;
  const ask = useCallback(() => toPullRequest({ runId }), [toPullRequest, runId]);
  const { value: found, problem, hasMoved } = useLook(run, ask);
  if (!found) {
    const again = { onAgain: asking.lookAgain, onCancel: onClose };
    return <Reading words="Asking where it would go." problem={problem} {...again} />;
  }
  if (found.existing) {
    return <OpenedNote request={found.existing} isNew={false} onClose={onClose} />;
  }
  const { files, hide, notProved } = found;
  const told = { title, fromChat, receipt, run, files: files.length, notProved, hide, home };
  const words = { title: titleFrom(told), body: descriptionFrom(told), ...typed };
  return (
    <RequestQuestion
      {...{ found, fromChat, words, asking, hasMoved }}
      onWords={(change) => onTyped({ ...typed, ...change })}
      onOpen={(uncommittedToo) => onOpen(found, words, uncommittedToo)}
      onCancel={onClose}
    />
  );
}

/** Asks before anything is sent, and leads to the pull request when it is there. */
export function RequestDialog(props: RequestProps) {
  const { run, onTyped, onClose } = props;
  const { openPullRequest } = useCalls();
  const asking = useAsking();
  const [opened, setOpened] = useState<{
    readonly request: PullRequest;
    readonly isNew: boolean;
  }>();
  const open = (found: ToPullRequest, words: RequestWords, uncommittedToo: boolean) =>
    asking.send(async () => {
      const seen = found.state;
      const answer = await openPullRequest({ runId: run.runId, seen, ...words, uncommittedToo });
      // Another branch has the name by now, so a new look finds another name.
      if (answer.result !== "opened") return "notSeen";
      setOpened({ request: answer.pullRequest, isNew: answer.isNew });
      onTyped({});
      return "done";
    });
  return (
    <Dialog
      title="Open a pull request"
      wide
      cross
      onClose={onClose}
      holds={asking.isBusy}
      focusTitle={asking.looks + (opened ? 1 : 0)}
    >
      {opened ? (
        <OpenedNote {...opened} onClose={onClose} />
      ) : (
        <Look key={asking.looks} {...{ ...props, asking }} onOpen={open} />
      )}
      {asking.problem ? <ProblemNote problem={asking.problem} /> : null}
    </Dialog>
  );
}
