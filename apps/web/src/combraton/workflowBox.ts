// Upstream's message box also holds the controls of a normal chat. A workflow takes none of them:
// no model, effort or permissions, no files, and no choice of a workspace, as each run makes its own.
const hidden = [
  "workflow-box",
  // The panel above and the box make one frame.
  "[&_[data-slot=composer-shell]]:before:rounded-t-none!",
  "[&_[data-slot=composer-host]]:rounded-t-none!",
  "[&_[data-slot=composer-host]]:before:rounded-t-none!",
  "[&_[data-chat-composer-controls]>*]:hidden",
  "[&_[data-chat-composer-resting-controls]>*]:hidden",
  "[&_[data-chat-composer-footer]>div:has(.lucide-paperclip)]:hidden",
  // In a narrow window one menu holds the computer and the workspace. It stays while it has the first.
  "[&_[data-composer-shortcut$='composer.workspace']:not([data-composer-shortcut*='composer.host'])]:hidden",
  // The line between the choice of the computer and that of the workspace goes with the second one.
  "[&_[data-slot=separator]:has(+[data-composer-shortcut='composer.workspace'])]:hidden",
];

// Without a provider, upstream shows a button there that never gets smaller, and it would lie over our
// choice. So it goes to a row of its own where both have no room.
const noProvider = [
  "[&_[data-chat-composer-footer]:has([data-chat-provider-unavailable])]:flex-wrap",
  "[&_[data-chat-composer-footer]:has([data-chat-provider-unavailable])]:gap-y-1.5",
  "[&_[data-chat-composer-actions]:has([data-chat-provider-unavailable])]:min-w-max",
];

// A run starts from the project's folder. A branch chosen for a worktree plays no part in it.
const noBranch = [
  "workflow-box-no-branch",
  "[&_[data-slot=combobox-trigger]:has(.lucide-git-branch)]:hidden",
];

/**
 * The classes of the box around upstream's message box. With Workflow they hide what has no part.
 * `ownWorkspace` says that the chat works in a worktree and not in the project's folder.
 */
export const workflowBoxClass = (isWorkflow: boolean, ownWorkspace = false): string =>
  [
    "relative",
    ...noProvider,
    ...(isWorkflow ? hidden : []),
    ...(isWorkflow && ownWorkspace ? noBranch : []),
  ].join(" ");

/** Whether a key of the message box still has its control in sight. A key without one does nothing. */
export function boxOffers(
  inBox: Element | null,
  control: "model" | "branch" | "previousWorktree",
): boolean {
  const box = inBox?.closest(".workflow-box");
  if (!box) return true;
  // A template is chosen: the whole box is out of sight.
  if (box.hasAttribute("hidden")) return false;
  return control === "branch" && !box.classList.contains("workflow-box-no-branch");
}
