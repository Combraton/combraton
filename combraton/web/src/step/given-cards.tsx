// Which parts the tab "Given" shows, made from what the server knows about one round of a step.
import { keysHidden, showSentence, type Workflow } from "@combraton/drawing";
import type { GivenMemory, GivenPart, StepDetails, WorkRow } from "@combraton/drawing/views";

import { KindBadge } from "../memory/kind-badge.tsx";
import { sourceWords } from "../memory/memory-words.ts";
import { YouSaid } from "../memory/you-said.tsx";
import type { Given } from "./given-card.tsx";
import { changesFrom, type Draft } from "./kept-changes.ts";

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

// "Retry rules, from Plan the retry rules".
function handOffName(stepId: string | undefined, { steps }: Workflow): string {
  const step = steps.find(({ id }) => id === stepId);
  if (step === undefined) return "From an earlier step";
  const gives =
    step.kind === "check" ? "The result" : step.kind === "question" ? "Your answer" : step.gives;
  const name = showSentence(step.name);
  return gives.trim() === "" ? `From ${name}` : `${capital(showSentence(gives))}, from ${name}`;
}

const names = {
  brief: "Written for this step",
  goal: "Your goal",
  note: "Your change for this path",
};

function cardOf(part: GivenPart, workflow: Workflow): Given {
  const { from, asked, text, change } = part;
  const marked = change === undefined ? {} : { change };
  switch (part.part) {
    case "brief":
    case "goal":
      return {
        name: names[part.part],
        draft: { part: part.part, was: text },
        may: "edit",
        ...marked,
      };
    case "handOff":
      return {
        name: handOffName(from, workflow),
        draft: {
          part: "handOff",
          ...(from === undefined ? {} : { id: from }),
          was: text,
        },
        may: "edit",
        ...marked,
      };
    case "sentBack":
      return {
        name: `From ${showSentence(workflow.steps.find(({ id }) => id === from)?.name ?? "a later step")}`,
        draft: { part: "handOff", was: text },
        may: "stay",
      };
    // The person's own words stay as they said them. The draft only holds the text.
    case "note":
      return { name: names.note, draft: { part: "brief", was: text }, may: "stay" };
    case "said":
      return {
        name: asked === undefined ? "You said" : `You were asked: ${showSentence(asked)}`,
        draft: { part: "brief", was: text },
        may: "stay",
      };
  }
}

function noteCard(memory: GivenMemory, rows: readonly WorkRow[]): Given {
  const { memoryId, text, quote, kind, confirmed, maybeOutdated } = memory;
  const source = sourceWords(memory, rows);
  return {
    name: showSentence(text),
    head: (
      <span className="flex min-w-0 flex-wrap items-center gap-2 text-[0.8125rem] text-muted-foreground">
        {kind === undefined ? null : <KindBadge kind={kind} />}
        {source === null && kind !== undefined ? null : (
          <span className="wrap-anywhere">{showSentence(source ?? "A note")}</span>
        )}
      </span>
    ),
    draft: { part: "memory", id: memoryId, was: showSentence(text) },
    may: "remove",
    children: (
      <>
        {maybeOutdated ? (
          <p className="text-[0.8125rem] text-warning-foreground">May be out of date.</p>
        ) : null}
        {confirmed ? null : quote === undefined ? (
          <p className="text-[0.8125rem] text-muted-foreground">Nobody has confirmed it.</p>
        ) : (
          <YouSaid quote={quote} className="text-[0.8125rem] text-muted-foreground" />
        )}
      </>
    ),
  };
}

/**
 * The person's changes, sorted by whether the step was given these parts in this round: `given`, with
 * the text of this round, and `gone`, which nothing can be done with but to take them back.
 */
export function sortDrafts(
  { parts = [], memoryGiven }: Pick<StepDetails, "parts" | "memoryGiven">,
  drafts: readonly Draft[],
) {
  const now = [
    ...parts.map(({ part, from: id, text: was }) => ({ part, id, was })),
    ...memoryGiven.map((one) => ({
      part: "memory" as const,
      id: one.memoryId,
      was: showSentence(one.text),
    })),
  ];
  const isAt = (draft: Draft) => (one: (typeof now)[number]) =>
    one.part === draft.part && one.id === draft.id;
  return {
    given: now.flatMap((one) =>
      drafts.filter((draft) => isAt(draft)(one)).map((draft) => ({ ...draft, was: one.was })),
    ),
    gone: drafts.filter((draft) => changesFrom([draft]).length > 0 && !now.some(isAt(draft))),
  };
}

/** What a changed part is called where its own card is not. */
export function draftName({ part, id, was }: Draft, workflow: Workflow): string {
  if (part === "memory") return keysHidden(was);
  return part === "handOff" ? handOffName(id, workflow) : names[part];
}

/** The cards of the tab, by the heading they stand under, with what the person did to them so far. */
export function givenCards(
  { parts = [], memoryGiven, memoryLeftOut = [] }: StepDetails,
  workflow: Workflow,
  rows: readonly WorkRow[],
  drafts: readonly Draft[],
) {
  const withDraft = (card: Given): Given => {
    const { part, id, was } = card.draft;
    const kept = drafts.find((one) => one.part === part && one.id === id);
    return kept === undefined || card.may === "stay" ? card : { ...card, draft: { ...kept, was } };
  };
  const of = (...kinds: readonly GivenPart["part"][]) =>
    parts
      .filter(({ part }) => kinds.includes(part))
      .map((part) => withDraft(cardOf(part, workflow)));
  const gone = memoryLeftOut.map(({ memoryId, text }): Given => ({
    name: "A note from memory",
    draft: { part: "memory", id: memoryId, was: showSentence(text) },
    may: "stay",
    change: "leftOut",
  }));
  return {
    brief: of("brief", "goal", "note"),
    handOffs: of("handOff"),
    said: of("said"),
    sentBack: of("sentBack"),
    memory: [...memoryGiven.map((one) => withDraft(noteCard(one, rows))), ...gone],
  };
}
