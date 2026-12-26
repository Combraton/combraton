// With Workflow chosen the message box shows no control that plays no part in a workflow.
import "../index.css";

import { KindChoice } from "@combraton/web";
import { GitBranchIcon } from "lucide-react";
import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../test/render";
import toolbar from "../components/BranchToolbar.tsx?raw";
import branchSelector from "../components/BranchToolbarBranchSelector.tsx?raw";
import { BranchToolbarEnvModeSelector } from "../components/BranchToolbarEnvModeSelector";
import { ComposerAttachButton } from "../components/chat/ComposerAttachmentStrip";
import { ComposerControl } from "../components/chat/ComposerControl";
import { ComposerPrimaryActions } from "../components/chat/ComposerPrimaryActions";
import composer from "../components/chat/ChatComposer.tsx?raw";
import controlsBar from "../components/chat/ComposerControlsBar.tsx?raw";
import { composerShortcutCommands } from "../components/chat/composerShortcuts";
import type { ChatComposerHandle } from "../components/chat/ChatComposer";
import { Combobox, ComboboxTrigger } from "../components/ui/combobox";
import { Separator } from "../components/ui/separator";
import { boxOffers, workflowBoxClass } from "./workflowBox";
import { useGoalWords, WorkflowFrame } from "./WorkflowFrame";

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
      <div className="flex">
        <Separator orientation="vertical" className="h-3.5!" data-testid="line" />
        <BranchToolbarEnvModeSelector
          envLocked={false}
          effectiveEnvMode="local"
          activeWorktreePath={null}
          onEnvModeChange={nothing}
        />
      </div>
      {/* Upstream draws its branch picker so: the control takes the place of the trigger. */}
      <Combobox>
        <ComboboxTrigger render={<ComposerControl size="xs" />}>
          <GitBranchIcon />
          main
        </ComboboxTrigger>
      </Combobox>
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
    await expect.element(screen.getByTestId("line")).not.toBeVisible();
    // The branch of the project's folder is where a run starts from.
    await expect.element(screen.getByText("main")).toBeVisible();
    // Which computer does the work still counts.
    await expect.element(screen.getByRole("button", { name: "Run on" })).toBeVisible();
  });

  // Each run has its own workspace then, made from the project's folder.
  it("shows no branch either when the chat works in a worktree", async () => {
    await using screen = await render(<Box className={workflowBoxClass(true, true)} />);
    await expect.element(screen.getByText("main")).not.toBeVisible();
  });

  it("shows them all again with One agent", async () => {
    await using screen = await render(<Box className={workflowBoxClass(false, true)} />);
    await expect.element(screen.getByTestId("line")).toBeVisible();
    await expect.element(screen.getByText("main")).toBeVisible();
    for (const name of noPart) {
      await expect.element(screen.getByLabelText(name).or(screen.getByText(name))).toBeVisible();
    }
  });

  // The first thing that a new person sees on a phone. Upstream's button never gets smaller.
  it.each([
    { window: 360, width: 318 },
    { window: 820, width: 500 },
    { window: 1440, width: 720 },
  ])(
    "covers no choice without a provider, in a window of $window px",
    async ({ window, width }) => {
      await page.viewport(window, 800);
      await using screen = await render(
        <div className={workflowBoxClass(false)} style={{ width }}>
          <div data-chat-composer-footer="true" className="flex min-w-0 flex-nowrap items-center">
            <div className="me-2">
              <ComposerAttachButton onOpenPicker={nothing} />
            </div>
            <div className="me-2">
              <KindChoice kind="agent" onChange={nothing} />
            </div>
            <div
              data-chat-composer-actions="right"
              className="flex min-w-0 flex-1 justify-end gap-2"
            >
              <div className="flex min-w-0 flex-1 items-center justify-end">
                <ComposerControl data-chat-provider-unavailable="true" className="shrink-0">
                  Open provider settings
                </ComposerControl>
              </div>
              <button type="button" className="w-20 shrink-0">
                Send
              </button>
            </div>
          </div>
        </div>,
      );
      const boxOf = (name: string) =>
        screen.getByRole("button", { name }).element().getBoundingClientRect();
      const [choice, provider, send] = [
        boxOf("Workflow"),
        boxOf("Open provider settings"),
        boxOf("Send"),
      ];
      expect(provider.left >= choice.right || provider.top >= choice.bottom).toBe(true);
      expect(send.right).toBeLessThanOrEqual(
        screen.container.getBoundingClientRect().left + width + 1,
      );
    },
  );

  it.each([
    { where: "Workflow", box: workflowBoxClass(true), ran: ["branch"] },
    { where: "Workflow in a worktree", box: workflowBoxClass(true, true), ran: [] },
    {
      where: "One agent",
      box: workflowBoxClass(false, true),
      ran: ["model", "more", "less", "branch", "previous"],
    },
    // A template is chosen: the whole box is out of sight.
    { where: "a template", box: workflowBoxClass(true), hidden: true, ran: [] },
  ])("answers only the keys of controls in sight, with $where", async ({ box, hidden, ran }) => {
    await using screen = await render(
      <div className={box} hidden={hidden}>
        <form aria-label="Message" />
      </div>,
    );
    const form = screen.container.querySelector("form");
    const done: string[] = [];
    // The stand-in composer has only what these keys ask for.
    const handle = {
      offers: (control) => boxOffers(form, control),
      isModelPickerOpen: () => false,
      toggleModelPicker: () => void done.push("model"),
      stepReasoningEffort: (direction) => void done.push(direction === 1 ? "more" : "less"),
    } satisfies Partial<ChatComposerHandle> as Partial<ChatComposerHandle> as ChatComposerHandle;
    const commands = composerShortcutCommands(
      { current: handle },
      {
        current: {
          openBranchPicker: () => void done.push("branch"),
          usePreviousWorktree: () => void done.push("previous"),
        },
      },
    );
    for (const key of [
      "modelPicker.toggle",
      "composer.increaseEffort",
      "composer.decreaseEffort",
      "composer.branch",
      "composer.previousWorktree",
    ] as const) {
      commands[key]?.({ event: new KeyboardEvent("keydown"), terminalFocusOwner: null });
    }
    expect(done).toEqual(ran);
  });

  it("says on the Send button what it does, and keeps the words of a normal chat", async () => {
    const send = {
      compact: false,
      canOperateThread: true,
      pendingAction: null,
      isRunning: false,
      canInterrupt: false,
      isSendBusy: false,
      sendDisabledReason: null,
      isEnvironmentUnavailable: false,
      isPreparingWorktree: false,
      hasSendableContent: true,
      onPreviousPendingQuestion: nothing,
      onInterrupt: nothing,
    };
    const start = { boxClass: "", hidesBox: false, choice: null, panel: null, sendOff: null };
    const box = (isWorkflow: boolean) => (
      <WorkflowFrame start={{ ...start, send: isWorkflow ? async () => undefined : null }}>
        <ComposerPrimaryActions {...send} />
      </WorkflowFrame>
    );
    await using screen = await render(box(true));
    const draw = screen.getByRole("button", { name: "Draw the workflow" });
    await expect.element(draw).toHaveTextContent("Draw the workflow");
    await screen.rerender(box(false));
    const submit = screen.getByRole("button", { name: "Submit message" });
    await expect.element(submit).toHaveTextContent("");
  });

  it("asks in the message box for what to build, and only with Workflow", async () => {
    const Asks = () => <p>{useGoalWords() ?? "as always"}</p>;
    const start = { boxClass: "", hidesBox: false, choice: null, panel: null, sendOff: null };
    const box = (send: (() => Promise<void>) | null) => (
      <WorkflowFrame start={{ ...start, send }}>
        <Asks />
      </WorkflowFrame>
    );
    await using screen = await render(box(async () => undefined));
    await expect
      .element(screen.getByText("What do you want to build? What must not break?"))
      .toBeVisible();
    await screen.rerender(box(null));
    await expect.element(screen.getByText("as always")).toBeVisible();
    // Both places of upstream's box that show it: the box itself, and its one line on a phone.
    expect(composer).toMatch(/goalWords \?\?\s+offeredPromptSuggestion \?\?/);
    expect(composer).toContain("(goalWords ?? stepWords ?? gt`Ask anything...`)");
  });

  // A release that renames them would bring the controls back without a word.
  it("finds the marks that upstream's message box sets", () => {
    expect(composer).toContain('data-chat-composer-footer="true"');
    expect(composer).toContain('data-chat-composer-controls="footer"');
    expect(composer).toContain('data-chat-composer-resting-controls="true"');
    expect(composer).toContain('data-chat-composer-actions="right"');
    expect(controlsBar).toContain('data-chat-provider-unavailable="true"');
    expect(toolbar).toContain('showWorkspaceMenu && !envModeLocked ? "composer.workspace" : ""');
    expect(branchSelector).toContain('<ComposerControl size="xs" />');
    expect(branchSelector).toContain("<GitBranchIcon");
    expect(composer).toContain("offers: (control) => boxOffers(composerFormRef.current, control)");
    // "/model" in the box opens no picker that is not there.
    expect(composer).toContain(
      'setIsComposerModelPickerOpen(boxOffers(composerFormRef.current, "model"))',
    );
  });
});
