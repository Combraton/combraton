import type { WorkView } from "@combraton/drawing/views";
import { useState } from "react";

import { useCalls } from "../calls.ts";
import { Button } from "../parts/button.tsx";
import { Field, fieldLook } from "../parts/field.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useSend } from "../use-send.ts";

/** When no drawing came out: let an agent try once more, with a few more words if the person likes. */
export function DrawAgain({ work }: { readonly work: WorkView }) {
  const { askForChange } = useCalls();
  const sending = useSend();
  const [words, setWords] = useState("");
  return (
    <form
      className="flex flex-col gap-2 rounded-xl border bg-card p-3 text-card-foreground"
      onSubmit={(event) => {
        event.preventDefault();
        void sending.send(() => askForChange({ workId: work.workId, words: words.trim() }));
      }}
    >
      <Field label="Anything to add to your goal? You can leave this empty.">
        <input
          value={words}
          onChange={(event) => setWords(event.target.value)}
          className={fieldLook}
        />
      </Field>
      <div>
        <Button type="submit" look="main" disabled={sending.off}>
          Let it draw again
        </Button>
      </div>
      {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
    </form>
  );
}
