import type { WorkView } from "@combraton/drawing/views";
import { TriangleAlertIcon } from "lucide-react";
import { useState } from "react";

import { Strip, stripRow } from "../bars/strip.tsx";
import { useCalls } from "../calls.ts";
import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { Field, fieldLook } from "../parts/field.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useWarnBeforeClose } from "../parts/warn-before-close.ts";
import { useSend } from "../use-send.ts";

// Why there is no drawing, and the chat where the agent tried.
function Reason({ work }: { readonly work: WorkView }) {
  const { openChat } = useHost();
  const chatId = work.drawnBy?.chatId;
  return (
    <div className={stripRow}>
      <TriangleAlertIcon aria-hidden className="mx-0.5 size-4 shrink-0 text-error" />
      <div role="alert" className="min-w-0 flex-[1_1_16rem] wrap-anywhere">
        <p className="font-semibold">There is no drawing.</p>
        {work.problems.map(({ text }) => (
          <p key={text}>{text}</p>
        ))}
      </div>
      {chatId ? (
        <Button size="small" onClick={() => openChat(chatId)}>
          Open its chat
        </Button>
      ) : null}
    </div>
  );
}

/** When no drawing came out: why, and one more try, with a few more words if the person likes. */
export function DrawAgain({ work }: { readonly work: WorkView }) {
  const { askForChange } = useCalls();
  const sending = useSend();
  const [words, setWords] = useState("");
  useWarnBeforeClose(words.trim() !== "" && !sending.sent, "Your words to add to the goal");
  return (
    <Strip edge="bad">
      <Reason work={work} />
      <form
        className="flex flex-col gap-2 py-2"
        onSubmit={(event) => {
          event.preventDefault();
          void sending.send(() => askForChange({ workId: work.workId, words: words.trim() }));
        }}
      >
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 basis-60">
            <Field label="Anything to add to your goal? You can leave this empty.">
              <input
                value={words}
                onChange={(event) => setWords(event.target.value)}
                className={fieldLook}
              />
            </Field>
          </div>
          <Button type="submit" look="main" disabled={sending.off}>
            Let it draw again
          </Button>
        </div>
        {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
      </form>
    </Strip>
  );
}
