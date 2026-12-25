import { type AgentId, agentNames } from "@combraton/drawing";
import { FolderIcon } from "lucide-react";

import { groundDots } from "../drawing/stage.tsx";
import { Button } from "../parts/button.tsx";

/** What a person sees before there is a project: one large button on the dotted ground. */
export function OpenProject({
  agents,
  onChoose,
  onWithout,
}: {
  /** The agents that can work now. */
  readonly agents: readonly AgentId[];
  readonly onChoose: () => void;
  /** Starts a chat without a project. `null` where this server has no place for one. */
  readonly onWithout: (() => void) | null;
}) {
  const names = agents.map((agent) => agentNames[agent]).join(", ");
  return (
    <div className="min-h-0 flex-1 overflow-auto bg-ground">
      <div
        className={`flex min-h-full flex-col items-center justify-center gap-3.5 px-6 py-12 text-center text-balance ${groundDots}`}
      >
        <h1 className="text-3xl font-bold tracking-[-0.025em]">Open a project</h1>
        <p className="max-w-84 text-sm text-soft">
          Pick the folder your code is in, or clone a repository. Combraton runs the coding agents
          you already have on it.
        </p>
        <Button look="main" size="big" onClick={onChoose}>
          <FolderIcon aria-hidden />
          Choose a folder
        </Button>
        {onWithout === null ? null : (
          <Button look="quiet" onClick={onWithout}>
            Start without a project
          </Button>
        )}
        {names === "" ? null : (
          <p className="max-w-84 text-[0.8125rem] text-muted-foreground">
            Ready to work: {names}. They use their own sign-ins.
          </p>
        )}
      </div>
    </div>
  );
}
