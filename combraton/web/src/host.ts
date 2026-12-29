// What our screens need from the app around them. The app fills it in, and the examples page fakes it.
import type { AgentId } from "@combraton/drawing";
import type { KeyName, KeyPlace } from "@combraton/drawing/keys";
import type { StartFrom, WorksWith } from "@combraton/drawing/views";
import { type ComponentType, createContext, type ReactNode, use } from "react";

import type { OwnNames, WorkflowChatOf } from "./ask/ask-chat.ts";
import type { Editors, NoEditors } from "./editors.ts";
import type { LineCommentsProps } from "./line-comments.ts";
import type { ProjectChat } from "./project/project-cards.ts";

/** An agent that is installed and signed in, with the models the person can pick for it. */
export interface ReadyAgent {
  readonly agent: AgentId;
  readonly models: readonly {
    readonly model: string;
    readonly name: string;
    /** How hard this model can think, the least first. Missing when nobody knows. */
    readonly efforts?: readonly { readonly effort: string; readonly name: string }[];
  }[];
  /** There may be more models than these. */
  readonly modelsIncomplete?: true;
}

/** The tabs that the whole workflow can have, by the names that stand in an address. */
export const wholeTabs = ["result", "chat", "changes", "plan"] as const;
/** One tab of the whole workflow. */
export type WholeTab = (typeof wholeTabs)[number];

/**
 * What a work's page shows. `stepId` is the step in the side panel, and `runId` the path it is of.
 * "workflow" is the whole workflow on a page of its own, without the drawing.
 */
export interface WorkPlace {
  readonly page: "drawing" | "workflow" | "steps" | "needsYou" | "compare" | "receipt";
  /** `null` means the newest run. */
  readonly runId: string | null;
  readonly stepId: string | null;
  /** Whether the drawing shows both paths or only that of `runId`, once the person has chosen. */
  readonly paths?: "both" | "one";
  /** The panel of the step opens on its changes, if it has any, and else on its chat. */
  readonly tab?: "changes";
  /**
   * The tab of the whole workflow, where somebody asked for it. The panel then shows it also where
   * it is hidden or has no room of its own.
   */
  readonly whole?: WholeTab;
}

/** What of a step's chat is shown: all of it, only what went wrong, or only what was said. */
export type ChatShow = "everything" | "problems" | "messages";

/** Something in a chat that went wrong. */
export interface ChatProblem {
  /** A command that failed, a file change that did not happen, something said, or work cut off. */
  readonly kind: "command" | "change" | "told" | "unfinished";
  /** The command, the file, what was said, or what was cut off. */
  readonly subject: string;
  /** How a failed command ended, when the agent says so. */
  readonly exitCode: number | null;
  /** What the failed command printed, or `null` when no command was it. */
  readonly output: string | null;
  /** When a usage limit ends, if the agent said so. */
  readonly resetsAt: string | null;
}

/** A template that is being changed: its name in the address, and the step that is open. */
export interface TemplatePlace {
  readonly id: string;
  readonly stepId: string | null;
}

/** A draft for which the person wants to say another goal. A new drawing takes its place. */
export interface OldDraft {
  readonly workId: string;
  readonly projectId: string;
  readonly title: string;
  readonly goal: string;
  /** The `version` of the drawing that the person looked at. */
  readonly seen: number;
  /** The agent and model that drew it. */
  readonly from: StartFrom;
}

/** A line of the log of all steps that comes from the run and not from a chat. */
export interface LogLine {
  readonly key: string;
  /** When it happened. */
  readonly at: string;
  /** What the search looks through. */
  readonly words: string;
  /** Which filter keeps it: what went wrong, what was said, or neither. */
  readonly is: "wrong" | "said" | "other";
  /** Only a part of what it tells is in `words`. */
  readonly isCut: boolean;
  readonly node: ReactNode;
}

/** A chat whose lines belong in the log, from the moment its step began in this run. */
export interface LogChat {
  readonly stepId: string;
  /** The name of the step. */
  readonly name: string;
  readonly chatId: string;
  readonly from: string;
  /** The step works in it at this moment. */
  readonly isWorking: boolean;
}

/** What the list of the log is asked for. */
export interface LogProps {
  readonly chats: readonly LogChat[];
  readonly lines: readonly LogLine[];
  /** Whether `lines` are all that the run has to tell. */
  readonly own: "loading" | "failed" | "there";
  readonly show: ChatShow;
  readonly query: string;
  /** Brings this line into view, each time `asked` grows. */
  readonly goTo: { readonly key: string; readonly asked: number } | null;
  /** The classes that make every line as wide as the page wants it. */
  readonly lane: string;
  /** Stands after the last line. */
  readonly children: ReactNode;
}

/** The pages that belong to a project and not to one piece of work. "work" is the one of all its work. */
export type ProjectPage = "work" | "memory" | "templates" | "rules" | "setup";

type Caps = readonly (readonly string[])[];

/** The keys as the person has set them in the app, and what they are called on this system. */
export interface Keys {
  /** Which of our keys was pressed, among those that work in these places. */
  readonly nameOf: (event: KeyboardEvent, places: readonly KeyPlace[]) => KeyName | null;
  /** Each way to press it, as the signs on the keys. Empty when the person took its keys away. */
  readonly capsOf: (name: KeyName) => Caps;
  /** The same for two keys of the app: its search for everything, and sending a message. */
  readonly ofApp: Readonly<Record<"search" | "send", Caps>>;
  /** Goes to where the person sees and changes all keys. */
  readonly openSettings: () => void;
}

/** The app around our screens, for the project or work that is open. */
export interface Host {
  readonly agents: readonly ReadyAgent[];
  /**
   * The name of the model that an agent uses in a project when nobody picks one, if it is known. With
   * "fast" and "Ultracode" behind it when the person's default has them on.
   */
  readonly usualModel: (projectId: string, agent: AgentId) => string | null;
  /**
   * The model behind a choice, where `null` is the usual one, and how hard it thinks when nobody picks
   * that, if it is known. `null` while the agent is not known.
   */
  readonly usualEffort: (
    projectId: string,
    agent: AgentId,
    model: string | null,
  ) => { readonly model: string; readonly effort: string | null } | null;
  /** What an agent would really get for a step now, or `null` when nobody knows. */
  readonly worksWith: (
    projectId: string,
    step: { readonly agent: AgentId; readonly model?: string; readonly effort?: string },
  ) => WorksWith | null;
  readonly projectName: (projectId: string) => string;
  /** Whether the server has said which projects it has, and this one is not among them. */
  readonly isProjectGone: (projectId: string) => boolean;
  /** Where the project lies, as short as a person writes it. Empty when nobody knows. */
  readonly projectFolder: (projectId: string) => string;
  /** The normal chats of a project that no work holds, kept up to date, for `children`. */
  readonly ProjectChats: ComponentType<{
    readonly projectId: string;
    readonly children: (chats: readonly ProjectChat[]) => ReactNode;
  }>;
  readonly openChat: (chatId: string) => void;
  /** Without a place, or with a part of one, the rest is the plain drawing. */
  readonly openWork: (workId: string, place?: Partial<WorkPlace>) => void;
  /**
   * With `template` it opens that one of the templates, to change it. Another step of the template on
   * the screen takes the place of the step before, so that one way back leads out of all of them.
   */
  readonly openProject: (projectId: string, page: ProjectPage, template?: TemplatePlace) => void;
  /** Goes from a template to the list of them. No way back leads into the template again. */
  readonly leaveTemplate: (projectId: string) => void;
  /**
   * While it is on the page, asks once before the person leaves with something that is not saved.
   * Another step of the same template is no leaving. `onLeave` drops what was not saved.
   */
  readonly LeaveGuard: ComponentType<{
    readonly isUnsaved: () => boolean;
    /** It is being saved, so the question says that. */
    readonly isSaving: boolean;
    readonly onLeave: () => void;
  }>;
  /** Opens the start of a workflow in the same project, with the old goal in the message box. */
  readonly changeGoal: (old: OldDraft) => void;
  /** Where the person signs in to an agent. */
  readonly openAgentSettings: () => void;
  /** Whether it is known that the person has to sign in to this agent first. */
  readonly isSignedOut: (agent: AgentId) => boolean;
  readonly back: () => void;
  readonly keys: Keys;
  /** Begins or goes on with a message in this chat, when the key is a letter or a sign. */
  readonly typeIntoChat: (event: KeyboardEvent, chat: Element) => void;
  /** Light or dark, as in the settings. */
  readonly look: { readonly isDark: boolean; readonly change: () => void };
  /** Opens an empty chat in this project. Without one the person chooses it first. */
  readonly newChat: (projectId: string | null) => void;
  /** The same with "Workflow" chosen at its message box. */
  readonly newWorkflow: (projectId: string) => void;
  /** Goes to the search in the sidebar, which opens for it. */
  readonly openSearch: () => void;
  /** Opens the page of all projects. */
  readonly openProjects: () => void;
  /** Lets the person choose a folder on this computer and makes it a project. */
  readonly openFolder: () => void;
  /**
   * While it is on the page, a panel stands beside a drawing, and the sidebar makes room when too
   * little is left between the two.
   */
  readonly PanelRoom: ComponentType<{ readonly isNarrow: boolean }>;
  /** Whether a menu or a dialog of the app lies over the page. Escape closes that first. */
  readonly isCovered: () => boolean;
  /** Rejected when the browser does not allow it. */
  readonly copyText: (text: string) => Promise<void>;
  /** The bar at the top of a page, with room for the app's own buttons. */
  readonly PageHeader: ComponentType<{ readonly children: ReactNode }>;
  /** The small picture of an agent. `AgentMark` in `parts` adds the name for screen readers. */
  readonly AgentPicture: ComponentType<{ readonly agent: AgentId }>;
  /**
   * The chat of a step with its message box, showing the lines that are asked for. Above them it
   * says how many it found, with `LinesFound`, and it opens what is folded around a hit.
   */
  readonly StepChat: ComponentType<{
    readonly chatId: string;
    readonly show: ChatShow;
    /** Only lines with these words, which are marked. Empty for all. */
    readonly query?: string;
    /** Grows each time the person asks for its end again, whatever they had scrolled to. */
    readonly asked?: number;
    /** The requests whose buttons stand above the chat, which does not ask them a second time. */
    readonly askedAbove?: readonly string[];
    /** Without the message box, because its agent has no folder to work in any more. */
    readonly readOnly?: boolean;
    /** The step in its run, whose message goes along when it gets another chat. */
    readonly step?: string | null;
  }>;
  /**
   * Hands what went wrong in a chat, oldest first, to `children`. Empty without a chat. `whole` is
   * false while earlier lines of the chat are not loaded.
   */
  readonly ChatProblems: ComponentType<{
    readonly chatId: string | null;
    readonly children: (problems: readonly ChatProblem[], whole: boolean) => ReactNode;
  }>;
  /**
   * The lines of these chats and of the run in the order of time, drawn as each chat draws them.
   * It loads a chat when its lines come into view, and says where lines are not loaded.
   */
  readonly RunLines: ComponentType<LogProps>;
  /** The chat about a whole workflow, kept up to date, for `children`. */
  readonly WorkflowChat: WorkflowChatOf;
  /** The person's home folder on the server, so that a report can leave their name out. */
  readonly homeFolder: string | null;
  /** `null` when no program can open here, above all when the page is on another computer. */
  readonly editors: Editors | null;
  /** What to tell the person while `editors` is `null`. */
  readonly noEditors: NoEditors;
  /** The versions of the app and of an agent, for a report about something that went wrong. */
  readonly versions: (agent: AgentId | null) => string;
  /**
   * The words of an agent, drawn as its chat draws them. It opens by itself, so nothing in it loads,
   * leads anywhere or starts: what is not plain, such as a link, is only text. Only `names` are ours.
   */
  readonly AgentText: ComponentType<{ readonly text: string; readonly names?: OwnNames }>;
  /** The difference of one or more files, with colours for its language. */
  readonly Patch: ComponentType<{ readonly patch: string }>;
  /** The differences of these files, where a click on a line opens a field for a comment. */
  readonly LineComments: ComponentType<LineCommentsProps>;
}

/** The project of the fields below it, for what depends on the project, such as the usual model. */
export const ProjectContext = createContext<string | null>(null);

/** The project of the drawing on the screen. `null` for a drawing that is of none. */
export const DrawnProjectContext = createContext<string | null>(null);

/** Gives the app to every screen below it. */
export const HostContext = createContext<Host | null>(null);

/** The app around the screen. */
export function useHost(): Host {
  const found = use(HostContext);
  if (found === null) throw new Error("A screen needs a HostContext.");
  return found;
}
