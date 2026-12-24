// With Workflow chosen the message box shows no control that plays no part in a workflow.
import "../index.css";

import { KindChoice } from "@combraton/web";
import { describe, expect, it } from "vite-plus/test";

import { render } from "../../test/render";
import toolbar from "../components/BranchToolbar.tsx?raw";
import { BranchToolbarEnvModeSelector } from "../components/BranchToolbarEnvModeSelector";
import { ComposerAttachButton } from "../components/chat/ComposerAttachmentStrip";
import composer from "../components/chat/ChatComposer.tsx?raw";
import { workflowBoxClass } from "./workflowBox";

const nothing = () => undefined;

// The attach button and the choice of the workspace are upstream's own. The marks on the footer are
// written here as its message box writes them.
function Box({ className }: { readonly className: string }) {
  return (
    <div className={className}>
      <div data-chat-composer-footer="true" className="flex">
        <div className="me-2">
          <ComposerAttachButton onOpenPicker={nothing} />
        </div>
        <div className="me-2">
          <KindChoice kind="workflow" onChange={nothing} />
        </div>
        <div data-chat-composer-controls="footer">
          <button type="button">6.3 Astra Low</button>
        </div>
      </div>
      <div data-chat-composer-resting-controls="true">
        <button type="button">Full access</button>
      </div>
      {/* In a narrow window one menu holds the computer and the workspace, or only one of them. */}
      <button type="button" data-composer-shortcut=" composer.workspace">
        Current worktree
      </button>
      <button type="button" data-composer-shortcut="composer.host composer.workspace">
        Run on
      </button>
      <BranchToolbarEnvModeSelector
        envLocked={false}
        effectiveEnvMode="local"
        activeWorktreePath={null}
        onEnvModeChange={nothing}
      />
    </div>
  );
}

const noPart = ["Attach files", "6.3 Astra Low", "Full access", "Workspace", "Current worktree"];

describe("the message box while Workflow is chosen", () => {
  it("shows only the controls that play a part", async () => {
    await using screen = await render(<Box className={workflowBoxClass(true)} />);
    for (const name of noPart) {
      await expect
        .element(screen.getByLabelText(name).or(screen.getByText(name)))
        .not.toBeVisible();
    }
    await expect.element(screen.getByRole("button", { name: "One agent" })).toBeVisible();
    // Which computer does the work still counts.
    await expect.element(screen.getByRole("button", { name: "Run on" })).toBeVisible();
  });

  it("shows them all again with One agent", async () => {
    await using screen = await render(<Box className={workflowBoxClass(false)} />);
    for (const name of noPart) {
      await expect.element(screen.getByLabelText(name).or(screen.getByText(name))).toBeVisible();
    }
  });

  // A release that renames them would bring the controls back without a word.
  it("finds the marks that upstream's message box sets", () => {
    expect(composer).toContain('data-chat-composer-footer="true"');
    expect(composer).toContain('data-chat-composer-controls="footer"');
    expect(composer).toContain('data-chat-composer-resting-controls="true"');
    expect(toolbar).toContain('showWorkspaceMenu && !envModeLocked ? "composer.workspace" : ""');
  });
});
