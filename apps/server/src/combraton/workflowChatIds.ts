// How the app knows a chat about a workflow, and all that may be used there. It imports nothing, because
// the adapters of the agents ask it too.

const ABOUT_A_WORKFLOW = "workflow-chat:";

/** The id of a new chat about a workflow. */
export const workflowChatId = (key: string): string => `${ABOUT_A_WORKFLOW}${key}`;

/**
 * Whether this is the chat about a whole workflow. Its agent reads what others wrote, and that can try to
 * give it orders. So here it can read, answer and propose, whatever the chat is set to.
 */
export const isWorkflowChat = (chatId: string): boolean => chatId.startsWith(ABOUT_A_WORKFLOW);

/**
 * Every tool of ours that an agent has in such a chat, and it has them only there. Whoever adds one that
 * changes something gives the agents' words a way to change it. "propose_change" only saves a proposal:
 * a person applies it, with a call that `onlyAPerson.ts` refuses to every program.
 */
export const workflowTools: ReadonlySet<string> = new Set([
  "propose_change",
  "workflow_state",
  "workflow_step",
  "workflow_step_chat",
  "workflow_drawing",
  "workflow_files",
  "workflow_file",
]);
