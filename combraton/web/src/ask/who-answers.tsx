// Which agent answers here, with its model and its effort, and the window in which the person changes that.
import { type AgentId, agentNames, effortName } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";
import { ChevronDownIcon } from "lucide-react";
import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";

import { type ReadyAgent, useHost } from "../host.ts";
import { AgentMark } from "../parts/agent-mark.tsx";
import { EffortSelect } from "../parts/effort-select.tsx";
import { useModelName } from "../parts/model-name.ts";
import { ModelSelect } from "../parts/model-select.tsx";
import type { Answerer } from "./ask-chat.ts";
import type { Chosen } from "./box-store.ts";

/** Why nobody can choose Gemini here, in the words with which the server refuses it. */
const noGemini = "Gemini cannot answer here yet. Nobody has checked that it only reads.";

/** The agents that can answer here now. */
export const answerersOf = (agents: readonly ReadyAgent[]): readonly AgentId[] =>
  agents.map(({ agent }) => agent).filter((agent) => agent !== "gemini");

/**
 * Who answers the next words, as the server decides it too: whom the person chose, else the agent of
 * this chat, else the one that drew, else the first one that can. `null` when there is none.
 */
export function whoAnswers(
  { drawnBy }: Pick<WorkView, "drawnBy">,
  agents: readonly ReadyAgent[],
  chosen: Chosen | null,
  by: Answerer | null,
): Chosen | null {
  if (chosen !== null) return chosen;
  if (by !== null) return by;
  const ready = answerersOf(agents);
  const drew = drawnBy !== null && ready.includes(drawnBy.agent) ? drawnBy : null;
  if (drew !== null) {
    const models = agents.find(({ agent }) => agent === drew.agent)?.models ?? [];
    const isOffered = models.some(({ model }) => model === drew.model);
    return { agent: drew.agent, model: isOffered ? (drew.model ?? null) : null, effort: null };
  }
  const [agent] = ready;
  return agent === undefined ? null : { agent, model: null, effort: null };
}

const field =
  "min-h-8.5 w-full min-w-0 rounded-lg border border-input bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

const Label = ({ name, children }: { readonly name: string; readonly children: ReactNode }) => (
  <label className="flex flex-col gap-1 text-xs font-semibold">
    {name}
    {children}
  </label>
);

interface ChooseProps {
  readonly who: Chosen;
  readonly onChoose: (next: Chosen) => void;
}

function AgentSelect({ who: { agent }, onChoose }: ChooseProps) {
  const ready = answerersOf(useHost().agents);
  const first = useRef<HTMLSelectElement>(null);
  useEffect(() => first.current?.focus(), []);
  return (
    <select
      ref={first}
      value={agent}
      onChange={({ target }) => {
        const next = ready.find((one) => one === target.value);
        if (next !== undefined) onChoose({ agent: next, model: null, effort: null });
      }}
      className={field}
    >
      {ready.includes(agent) ? null : (
        <option value={agent}>{agentNames[agent]} (not ready)</option>
      )}
      {ready.map((one) => (
        <option key={one} value={one}>
          {agentNames[one]}
        </option>
      ))}
      <option value="gemini" disabled>
        Gemini (not here yet)
      </option>
    </select>
  );
}

function Choices({ who, onChoose }: ChooseProps) {
  const { agent, model, effort } = who;
  return (
    <>
      <Label name="Who answers">
        <AgentSelect who={who} onChoose={onChoose} />
      </Label>
      <Label name="Model">
        <ModelSelect
          agent={agent}
          model={model}
          // Another model can have other efforts.
          onChange={(next) => onChoose({ agent, model: next, effort: null })}
          className={field}
        />
      </Label>
      <Label name="Effort">
        <EffortSelect
          agent={agent}
          model={model}
          effort={effort}
          onChange={(next) => onChoose({ agent, model, effort: next })}
          className={field}
        />
      </Label>
      <p className="text-xs text-muted-foreground">{noGemini}</p>
    </>
  );
}

// A press anywhere else closes the window, and so does Escape, which then does nothing more.
function useWaysOut(isOpen: boolean, close: (keepsKeyboard: boolean) => void) {
  const box = useRef<HTMLDivElement>(null);
  const onPress = useEffectEvent(({ target }: PointerEvent) => {
    if (target instanceof Node && !box.current?.contains(target)) close(false);
  });
  useEffect(() => {
    if (!isOpen) return undefined;
    window.addEventListener("pointerdown", onPress, true);
    return () => window.removeEventListener("pointerdown", onPress, true);
  }, [isOpen]);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !isOpen) return;
    event.preventDefault();
    close(true);
  };
  return { box, onKeyDown };
}

// The name of the model and the effort that the agent really gets, as far as the app knows them.
function useNames(projectId: string, { agent, model, effort }: Chosen) {
  const { usualModel, usualEffort } = useHost();
  const nameOf = useModelName();
  const usual = usualEffort(projectId, agent, model);
  const level = effort ?? usual?.effort ?? null;
  const id = model ?? usual?.model ?? null;
  return {
    model: id === null ? usualModel(projectId, agent) : nameOf(agent, id),
    effort: level === null ? null : effortName(level),
  };
}

/** Shows who answers. Pressed, it lets the person choose another agent, model or effort. */
export function WhoAnswers({
  who,
  projectId,
  onChoose,
}: {
  readonly who: Chosen;
  readonly projectId: string;
  readonly onChoose: (next: Chosen) => void;
}) {
  const [isOpen, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const close = (keepsKeyboard: boolean) => {
    setOpen(false);
    if (keepsKeyboard) button.current?.focus();
  };
  const { box, onKeyDown } = useWaysOut(isOpen, close);
  const { model, effort } = useNames(projectId, who);
  return (
    <div ref={box} onKeyDown={onKeyDown} className="min-w-0">
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => setOpen(!isOpen)}
        className="flex max-w-full cursor-pointer items-center gap-1.5 rounded-md py-1 text-[0.8125rem] font-medium outline-none hover:text-soft focus-visible:ring-2 focus-visible:ring-ring"
      >
        <AgentMark agent={who.agent} />
        <span className="min-w-0 truncate">
          {model ?? agentNames[who.agent]}
          {effort === null ? null : <span className="text-muted-foreground"> {effort}</span>}
        </span>
        <ChevronDownIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      </button>
      {isOpen ? (
        <div
          role="dialog"
          aria-label="Who answers here"
          // Over all of the message box, which goes on saying whom the words are for.
          className="absolute end-0 bottom-full z-10 mb-2 flex max-h-[50dvh] w-72 max-w-[80vw] flex-col gap-2.5 overflow-auto rounded-xl border bg-popover p-3 shadow-lg"
        >
          <Choices who={who} onChoose={onChoose} />
        </div>
      ) : null}
    </div>
  );
}
