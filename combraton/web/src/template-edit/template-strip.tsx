// The strip over a template: what somebody else did, what the rules say, and how to mend it.
import type { Problem } from "@combraton/drawing";

import { StripCommands } from "../bars/commands-to-read.tsx";
import { HintsInFull, RulesRow } from "../bars/draft-rules.tsx";
import { Strip, stripRow } from "../bars/strip.tsx";
import { ProblemList } from "../edit/problem-list.tsx";
import { Button } from "../parts/button.tsx";
import type { Elsewhere, TemplateEdits, TemplateStore } from "./template-store.ts";

// What somebody else did, and the button that saves the person's own in spite of it.
function wordsFor(elsewhere: Elsewhere, name: string) {
  if (elsewhere.is === "changed") {
    const others = elsewhere.template.workflow.name;
    return [`Somebody changed “${others}” since you opened it.`, "Save mine over it"] as const;
  }
  const why =
    elsewhere.is === "gone"
      ? `“${name}” was removed since you opened it.`
      : `The file of “${name}” cannot be read any more. ${elsewhere.text} Mend it, then try again.`;
  return [why, "Save it as a new one"] as const;
}

// Nothing goes over what somebody else saved before the person has said so.
function MetSomebody({
  edits: { elsewhere, mine },
  store,
  onSave,
}: {
  readonly edits: TemplateEdits;
  readonly store: TemplateStore;
  readonly onSave: () => void;
}) {
  if (elsewhere === null) return null;
  const [words, saveMine] = wordsFor(elsewhere, mine.workflow.name);
  const keep = () => {
    store.keepMine();
    onSave();
  };
  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-2 gap-y-1.5 py-1.5">
      <p className="min-w-0 flex-[1_1_16rem] font-semibold wrap-anywhere">{words}</p>
      {elsewhere.is === "broken" ? (
        <Button size="small" onClick={onSave}>
          Try again
        </Button>
      ) : null}
      <Button size="small" onClick={keep}>
        {saveMine}
      </Button>
      {elsewhere.is === "changed" ? (
        <Button size="small" onClick={store.takeTheirs}>
          Take theirs
        </Button>
      ) : null}
    </div>
  );
}

/** What there is to say about a template while it is being changed. */
export function TemplateStrip({
  edits,
  store,
  problems,
  onSave,
  onOpen,
}: {
  readonly edits: TemplateEdits;
  readonly store: TemplateStore;
  readonly problems: readonly Problem[];
  readonly onSave: () => void;
  readonly onOpen: (stepId: string) => void;
}) {
  const { mine, said, typing, elsewhere } = edits;
  const broken = problems.filter(({ level }) => level === "mustFix");
  const looks = problems.filter(({ level }) => level === "look");
  const list = { drawing: mine, problems: broken, store, onOpen };
  const last = said ? (
    <p role="status" aria-live={typing ? "off" : "polite"} className="font-medium">
      {said}
    </p>
  ) : null;
  return (
    <Strip edge={broken.length > 0 ? "bad" : elsewhere ? "waiting" : "quiet"}>
      {elsewhere ? <MetSomebody {...{ edits, store, onSave }} /> : null}
      <div className={stripRow}>
        <RulesRow {...{ broken, looks }} toFix={broken.length} until="saved" said={last} />
        {broken.length === 1 ? <ProblemList {...list} until="saved" /> : null}
      </div>
      <StripCommands workflow={mine.workflow} values={mine.values} />
      <div className="py-1.5 empty:hidden">
        <HintsInFull problems={problems} />
      </div>
      {broken.length > 1 ? <ProblemList {...list} until="saved" /> : null}
    </Strip>
  );
}
