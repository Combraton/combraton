// What the person changed and what no card of the tab "Given" can show: the changes of a part that the
// step was not given again, and all that came too late to be sent.
import { showSentence, type Workflow } from "@combraton/drawing";
import { agentNames } from "../parts/agent-mark.tsx";
import { Button } from "../parts/button.tsx";
import { useModelName } from "../parts/model-name.ts";
import { shownLines } from "../receipt/shown.ts";
import { wordsLook } from "./given-card.tsx";
import { draftName } from "./given-cards.tsx";
import { changesFrom, type Draft, isLeftOut, type Kept } from "./kept-changes.ts";

const says = "text-[0.78125rem] text-warning-foreground";
const card = "flex flex-col gap-1 rounded-[10px] border bg-card px-2.5 py-2";
const title = "min-w-0 text-[0.8125rem] font-bold wrap-anywhere";

// What they typed, or what they removed, crossed out.
function Words({ draft }: { readonly draft: Draft }) {
  const { part, was, text = was } = draft;
  const shown = part === "handOff" ? shownLines : (words: string) => words;
  return isLeftOut(draft) ? (
    <p className={`${wordsLook} text-muted-foreground`}>
      <del>{shown(was)}</del>
    </p>
  ) : (
    <p className={wordsLook}>{shown(text)}</p>
  );
}

/** Changes of parts that the step was not given in its latest round. They can only be taken back. */
export function GoneParts({
  drafts,
  workflow,
  onChange,
}: {
  readonly drafts: readonly Draft[];
  readonly workflow: Workflow;
  readonly onChange: (draft: Draft) => void;
}) {
  if (drafts.length === 0) return null;
  return (
    <ul aria-label="Changes that are not sent" className="flex flex-col gap-2">
      {drafts.map((draft) => {
        const { text: _text, isOff: _isOff, ...first } = draft;
        const name = draftName(draft, workflow);
        return (
          <li key={`${draft.part} ${draft.id ?? ""}`} className={card}>
            <div className="flex min-h-7 flex-wrap items-center gap-x-2 gap-y-1">
              <h4 className={title}>{draft.part === "memory" ? "A note from memory" : name}</h4>
              <Button
                look="quiet"
                size="small"
                className="ms-auto"
                aria-label={`Put back: ${name}`}
                onClick={() => onChange(first)}
              >
                Put back
              </Button>
            </div>
            <Words draft={draft} />
            <p className={says}>
              This step was not given it in its latest round, so your change is not sent.
            </p>
          </li>
        );
      })}
    </ul>
  );
}

/** All that the person changed and wrote when it came too late, to read and to copy. */
export function LateParts({
  kept: { drafts, note, by },
  workflow,
  isBegun,
}: {
  readonly kept: Kept;
  readonly workflow: Workflow;
  /** The work has its second path. Else its first one was merged, or its folder is gone. */
  readonly isBegun: boolean;
}) {
  const nameOf = useModelName();
  const changed = drafts.filter((draft) => changesFrom([draft]).length > 0);
  return (
    <section aria-label="What you changed" className="flex flex-col gap-2">
      <h3 className="text-[0.8125rem] font-bold">What you changed</h3>
      <p className={says}>
        {isBegun
          ? "Not sent. The new path started without it."
          : "Not sent. No new path can start from this run any more."}
      </p>
      <ul className="flex flex-col gap-2">
        {changed.map((draft) => (
          <li key={`${draft.part} ${draft.id ?? ""}`} className={card}>
            <h4 className={title}>
              {draft.part === "memory" ? "A note from memory" : draftName(draft, workflow)}
            </h4>
            <Words draft={draft} />
          </li>
        ))}
        {note.trim() === "" ? null : (
          <li className={card}>
            <h4 className={title}>What else should be different</h4>
            <p className={wordsLook}>{note}</p>
          </li>
        )}
      </ul>
      {by === null ? null : (
        <p className="text-[0.8125rem] text-muted-foreground">
          {showSentence(
            `You chose ${agentNames[by.agent]}${by.model === null ? "" : `, ${nameOf(by.agent, by.model)}`}.`,
          )}
        </p>
      )}
    </section>
  );
}
