// What our screens need from the app around them. The app fills it in, and the examples page fakes it.
import type { AgentId } from "@combraton/drawing";
import { type ComponentType, createContext, type ReactNode, use } from "react";

/** An agent that is installed and signed in, with the models the person can pick for it. */
export interface ReadyAgent {
  readonly agent: AgentId;
  readonly models: readonly { readonly model: string; readonly name: string }[];
}

/** What a work's page shows. `runId` picks a path and `stepId` the step in the side panel. */
export interface WorkPlace {
  readonly page: "drawing" | "needsYou" | "compare" | "receipt";
  /** `null` means the newest run. */
  readonly runId: string | null;
  readonly stepId: string | null;
}

/** The pages that belong to a project and not to one piece of work. */
export type ProjectPage = "memory" | "templates" | "rules";

/** The app around our screens, for the project or work that is open. */
export interface Host {
  readonly agents: readonly ReadyAgent[];
  readonly projectName: (projectId: string) => string;
  readonly openChat: (chatId: string) => void;
  /** Without a place, or with a part of one, the rest is the plain drawing. */
  readonly openWork: (workId: string, place?: Partial<WorkPlace>) => void;
  readonly openProject: (projectId: string, page: ProjectPage) => void;
  /** Where the person signs in to an agent. */
  readonly openAgentSettings: () => void;
  readonly back: () => void;
  /** Rejected when the browser does not allow it. */
  readonly copyText: (text: string) => Promise<void>;
  /** The bar at the top of a page, with room for the app's own buttons. */
  readonly PageHeader: ComponentType<{ readonly children: ReactNode }>;
  /** The small picture of an agent. `AgentMark` in `parts` adds the name for screen readers. */
  readonly AgentPicture: ComponentType<{ readonly agent: AgentId }>;
  /** The chat of a step with its message box, the same one as anywhere in the app. */
  readonly StepChat: ComponentType<{ readonly chatId: string }>;
  /** The difference of one or more files, with colours for its language. */
  readonly Patch: ComponentType<{ readonly patch: string }>;
}

/** Gives the app to every screen below it. */
export const HostContext = createContext<Host | null>(null);

/** The app around the screen. */
export function useHost(): Host {
  const found = use(HostContext);
  if (found === null) throw new Error("A screen needs a HostContext.");
  return found;
}
