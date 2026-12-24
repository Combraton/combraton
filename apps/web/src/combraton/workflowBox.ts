// Upstream's message box also holds the controls of a normal chat. A workflow takes none of them:
// no model, effort or permissions, no files, and no choice of a workspace, as each run makes its own.
const hidden = [
  "[&_[data-chat-composer-controls]>*]:hidden",
  "[&_[data-chat-composer-resting-controls]>*]:hidden",
  "[&_[data-chat-composer-footer]>div:has(.lucide-paperclip)]:hidden",
  // In a narrow window one menu holds the computer and the workspace. It stays while it has the first.
  "[&_[data-composer-shortcut$='composer.workspace']:not([data-composer-shortcut*='composer.host'])]:hidden",
  // The line between the choice of the computer and that of the workspace goes with the second one.
  "[&_[data-slot=separator]:has(+[data-composer-shortcut='composer.workspace'])]:hidden",
];

/** The classes of the box around upstream's message box. With Workflow they hide what has no part. */
export const workflowBoxClass = (isWorkflow: boolean): string =>
  ["relative", ...(isWorkflow ? hidden : [])].join(" ");
