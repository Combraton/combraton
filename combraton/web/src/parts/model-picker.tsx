import type { AgentId } from "@combraton/drawing";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { type KeyboardEvent, use, useId, useState } from "react";

import { ProjectContext, useHost } from "../host.ts";
import { floatingLook, useFloating } from "./floating.ts";
import { scrollIntoSight } from "./into-sight.ts";
import { useModelName } from "./model-name.ts";
import { SearchField } from "./search-field.tsx";
import { WholeName } from "./whole-name.tsx";

/** One model to choose. The id `null` is the usual one of the agent. */
interface Choice {
  readonly id: string | null;
  readonly name: string;
}

interface PickerProps {
  readonly agent: AgentId;
  readonly model: string | null;
  readonly onChange: (model: string | null) => void;
  readonly className: string;
  /** The id of the word that names the list. */
  readonly labelledBy: string;
}

// The usual one first. A model that is chosen stays, also when the agent no longer offers it.
function useChoices({ agent, model }: Pick<PickerProps, "agent" | "model">): readonly Choice[] {
  const { agents, usualModel } = useHost();
  const nameOf = useModelName();
  const projectId = use(ProjectContext);
  const usual = projectId === null ? null : usualModel(projectId, agent);
  const ids = (agents.find((one) => one.agent === agent)?.models ?? []).map((one) => one.model);
  const all = model === null || ids.includes(model) ? ids : [model, ...ids];
  return [
    { id: null, name: usual === null ? "The usual one" : `${usual} (usual)` },
    ...all.map((id) => ({ id, name: nameOf(agent, id) })),
  ];
}

// Every word that is typed has to be in the name or in the id, in any order. Who types the name of a
// model means that one, and not the usual one that happens to be the same today.
function found(choices: readonly Choice[], typed: string): readonly Choice[] {
  const words = typed.toLowerCase().split(/\s+/);
  return choices.filter(({ id, name }) => {
    const text = (id === null ? "The usual one" : `${name} ${id}`).toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

const moves: Readonly<Record<string, number>> = { ArrowDown: 1, ArrowUp: -1 };

interface ListProps {
  readonly choices: readonly Choice[];
  readonly chosen: string | null;
  readonly onPick: (id: string | null) => void;
}

// What is typed, the entries that have it, and the one that the arrow keys are at.
function useSearch({ choices, chosen, onPick }: ListProps) {
  const [typed, setTyped] = useState("");
  const [at, setAt] = useState(() => choices.findIndex(({ id }) => id === chosen));
  const listId = useId();
  const optionId = (index: number) => `${listId}-${index}`;
  const shown = found(choices, typed);
  const type = (next: string) => {
    setTyped(next);
    setAt(0);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const move = moves[event.key];
    if (event.nativeEvent.isComposing || (move === undefined && event.key !== "Enter")) return;
    event.preventDefault();
    const picked = shown[at];
    if (move === undefined) {
      if (picked) onPick(picked.id);
      return;
    }
    const next = Math.max(0, Math.min(shown.length - 1, at + move));
    setAt(next);
    scrollIntoSight(document.getElementById(optionId(next)));
  };
  return { typed, type, at, setAt, listId, optionId, shown, onKeyDown };
}

const focusField = (list: HTMLElement | null) => list?.querySelector("input")?.focus();

function List(props: ListProps) {
  const { chosen, onPick } = props;
  const { typed, type, at, setAt, listId, optionId, shown, onKeyDown } = useSearch(props);
  return (
    <div ref={focusField} onKeyDown={onKeyDown} className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 border-b p-1.5">
        <SearchField
          label="Search the models"
          value={typed}
          onChange={type}
          list={{ id: listId, at: shown[at] ? optionId(at) : undefined }}
        />
      </div>
      <div id={listId} role="listbox" aria-label="Models" className="overflow-auto p-1.5">
        {shown.map(({ id, name }, index) => (
          <div
            key={id ?? ""}
            id={optionId(index)}
            role="option"
            aria-selected={id === chosen}
            data-at={index === at || undefined}
            onPointerMove={() => setAt(index)}
            onClick={() => onPick(id)}
            className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 text-sm data-at:bg-accent"
          >
            <CheckIcon
              aria-hidden
              className={`mt-0.5 size-4 shrink-0 ${id === chosen ? "" : "invisible"}`}
            />
            <span className="min-w-0 wrap-anywhere">{name}</span>
          </div>
        ))}
      </div>
      <p
        role="status"
        className="px-3 pb-3 text-sm wrap-anywhere text-muted-foreground empty:hidden"
      >
        {shown.length === 0 ? `No model has “${typed.trim()}” in its name.` : null}
      </p>
    </div>
  );
}

/** The models of an agent to choose from, after its usual one, with a field to search in them. */
export function ModelPicker({ onChange, className, labelledBy, ...of }: PickerProps) {
  const choices = useChoices(of);
  const { isOpen, close, ofButton, ofBox } = useFloating(280);
  const chosen = choices.find(({ id }) => id === of.model)?.name ?? "";
  return (
    <>
      <WholeName name={chosen}>
        <button
          {...ofButton}
          type="button"
          role="combobox"
          aria-haspopup="dialog"
          aria-labelledby={labelledBy}
          className={`${className} flex cursor-pointer items-center gap-1.5 text-start`}
        >
          <span className="min-w-0 flex-1 truncate">{chosen}</span>
          <ChevronDownIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      </WholeName>
      <div {...ofBox} role="dialog" aria-label="Choose a model" className={floatingLook}>
        {isOpen ? (
          <List
            choices={choices}
            chosen={of.model}
            onPick={(id) => {
              close();
              if (id !== of.model) onChange(id);
            }}
          />
        ) : null}
      </div>
    </>
  );
}
