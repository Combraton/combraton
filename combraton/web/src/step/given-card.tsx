// One part of what a step was given: its words, and what the person does to them.
import { keysHidden } from "@combraton/drawing";
import type { GivenPart } from "@combraton/drawing/views";
import { type ReactNode, type RefObject, useRef, useState } from "react";

import { Button } from "../parts/button.tsx";
import { fieldLook } from "../parts/field.tsx";
import { shownLines } from "../receipt/shown.ts";
import { type Draft, isLeftOut } from "./kept-changes.ts";

/** One card of the tab "Given". */
export interface Given {
  /** What it is, for the person and for the names of its buttons. */
  readonly name: string;
  /** What stands in place of the name. */
  readonly head?: ReactNode;
  readonly draft: Draft;
  /** A part that can only be removed, or that stays as it is. */
  readonly may: "edit" | "remove" | "stay";
  /** What the person did to it before this path. */
  readonly change?: GivenPart["change"];
  readonly children?: ReactNode;
}

/** How the words of a part look. */
export const wordsLook = "text-[0.84375rem] leading-[1.45] whitespace-pre-wrap wrap-anywhere";
const saysLook = "text-[0.78125rem] text-warning-foreground";

const past = { rewritten: "You changed this for this path.", leftOut: "You left this out." };

function Says({ draft, change }: Pick<Given, "draft" | "change">) {
  if (change) return <p className={saysLook}>{past[change]}</p>;
  if (isLeftOut(draft)) return <p className={saysLook}>Left out the next time this step runs.</p>;
  if (draft.text === undefined || draft.text === draft.was) return null;
  return <p className={saysLook}>Changed for the next time this step runs.</p>;
}

interface ButtonsProps {
  readonly card: Given;
  readonly isOpen: boolean;
  readonly field: RefObject<HTMLTextAreaElement | null>;
  readonly onOpen: (isOpen: boolean) => void;
  readonly onChange: (draft: Draft) => void;
}

function Buttons({ card, isOpen, field, onOpen, onChange }: ButtonsProps) {
  const { name, draft, may } = card;
  const isOff = isLeftOut(draft) && !isOpen;
  const { text: typed = draft.was, isOff: _isOff, ...first } = draft;
  // An empty text is no text to put back.
  const isTyped = typed.trim() !== "" && typed !== draft.was;
  const back = isTyped ? { ...first, text: typed } : first;
  const remove = () => {
    onOpen(false);
    onChange(isOff ? back : { ...back, isOff: true });
  };
  const edit = useRef<HTMLButtonElement>(null);
  // The button goes with the change, so the keyboard goes first.
  const undo = () => {
    (field.current ?? edit.current)?.focus();
    onChange(first);
  };
  const small = { look: "quiet", size: "small" } as const;
  return (
    <span className="ms-auto flex flex-wrap justify-end">
      {isOff || may !== "edit" ? null : (
        <Button
          {...small}
          ref={edit}
          aria-label={`${isOpen ? "Done" : "Edit"}: ${name}`}
          onClick={() => onOpen(!isOpen)}
        >
          {isOpen ? "Done" : "Edit"}
        </Button>
      )}
      {!isOff && isTyped ? (
        <Button {...small} aria-label={`Undo the change: ${name}`} onClick={undo}>
          Undo
        </Button>
      ) : null}
      <Button {...small} aria-label={`${isOff ? "Put back" : "Remove"}: ${name}`} onClick={remove}>
        {isOff ? "Put back" : "Remove"}
      </Button>
    </span>
  );
}

/**
 * Shows the part. With `onChange` the person can change it, and nothing of that is sent yet. Only the
 * field to change it has a key that is in it, because its words go to the agent.
 */
export function GivenCard({
  card: given,
  onChange,
}: {
  readonly card: Given;
  readonly onChange: ((draft: Draft) => void) | null;
}) {
  const card = { ...given, name: keysHidden(given.name) };
  const { name, head, draft, may, change, children } = card;
  const [isOpen, setOpen] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const { text = draft.was } = draft;
  // Agents and programs worded it, so no sign in it may hide or turn letters.
  const shown = (words: string) =>
    draft.part === "handOff" ? shownLines(words) : keysHidden(words);
  const isGone = change === "leftOut" || (isLeftOut(draft) && !isOpen);
  return (
    <li className="flex flex-col gap-1 rounded-[10px] border bg-card px-2.5 py-2">
      <div className="flex min-h-7 flex-wrap items-center gap-x-2 gap-y-1">
        {head ?? <h4 className="min-w-0 text-[0.8125rem] font-bold wrap-anywhere">{name}</h4>}
        {onChange === null || may === "stay" ? null : (
          <Buttons {...{ card, isOpen, field, onChange }} onOpen={setOpen} />
        )}
      </div>
      {isOpen && onChange ? (
        <textarea
          ref={field}
          autoFocus
          rows={3}
          aria-label={`Text given to the agent: ${name}`}
          value={text}
          onChange={(event) => onChange({ ...draft, text: event.target.value })}
          className={`${fieldLook} field-sizing-content max-h-[50vh] min-h-18`}
        />
      ) : isGone ? (
        <p className={`${wordsLook} text-muted-foreground`}>
          <del>{shown(draft.was)}</del>
        </p>
      ) : (
        <p className={wordsLook}>{shown(text)}</p>
      )}
      {children}
      <Says draft={draft} change={change} />
    </li>
  );
}
