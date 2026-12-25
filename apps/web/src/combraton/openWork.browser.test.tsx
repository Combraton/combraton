// What an agent did, in the chat of its step: it stands open, and what failed shows its output.
import "../index.css";

import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import { EnvironmentId, RunId, ThreadId } from "@combraton-base/contracts";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { describe, expect, it } from "vite-plus/test";

import { render } from "../../test/render";
import { ReadOnlyThreadTimeline } from "../components/chat/ReadOnlyThreadTimeline";
import { makeThreadProjectionFixture } from "../test-fixtures";
import { callsFor } from "./calls";
import { KnownChat } from "./knownChat";
import { item, runs, says, told } from "./runLog/fixtures/logExamples";
import { StepChat } from "./StepChat";
import { stepLabel, StepWorkContext } from "./StepWork";

const here = EnvironmentId.make("here");
Object.assign(callsFor(here), callsOf("agent-failed"));
const turn = RunId.make("turn");
const wrong = "error TS2304: Cannot find name 'outgoing'.";
const typecheck = item("chat", 10, {
  type: "command_execution",
  input: "npm run typecheck",
  output: wrong,
  exitCode: 2,
});
const inTurn = (items: readonly ReturnType<typeof item>[]) =>
  items.map((one) => ({ ...one, item: { ...one.item, runId: turn } }));
const visibleTurnItems = inTurn([
  told("chat", 0, "Build the queue.", "app"),
  typecheck,
  runs("chat", 20, "npm test"),
  says("chat", 40, "The queue sends each message once."),
]);

const inBox = (chat: React.ReactNode) =>
  render(<div className="flex h-[700px] w-[560px] flex-col bg-card text-foreground">{chat}</div>);

const stepChat = (chatId: string) =>
  inBox(
    <KnownChat threadRef={scopeThreadRef(here, ThreadId.make(chatId))} items={visibleTurnItems}>
      <StepChat environmentId={here} chatId={chatId} show="everything" readOnly />
    </KnownChat>,
  );

// The app's timeline by itself. In our chat of a step whose folder is gone no turn has a fold.
const timeline = (threadKey: string, isStep: boolean, lines = visibleTurnItems) =>
  inBox(
    <StepWorkContext value={isStep}>
      <ReadOnlyThreadTimeline
        threadKey={threadKey}
        projection={{ ...makeThreadProjectionFixture(), visibleTurnItems: lines }}
        historyControls={undefined}
        turnItemSource={{ detail: () => null as never }}
        attachmentUrls={() => new Map()}
        onImageExpand={() => undefined}
        onFileOpen={() => undefined}
        renderHtmlRender={() => null}
      >
        {() => null}
      </ReadOnlyThreadTimeline>
    </StepWorkContext>,
  );

describe("the chat of a step", () => {
  it("shows the finished work, and the output of the command that failed", async () => {
    await using screen = await stepChat("agent-failed-chat-build");
    await expect.element(screen.getByText("exit 2").first()).toBeVisible();
    await expect.element(screen.getByText(wrong)).toBeVisible();
    await expect.element(screen.getByText("exit 0")).toBeVisible();
    const lines = screen.container.querySelectorAll("[data-command-failed]");
    expect(lines).toHaveLength(1);
    expect(lines[0]?.textContent).toContain("npm run typecheck");
  });

  it("keeps folded and closed what the person closed", async () => {
    const [fold, command] = [{ name: /^Worked/ }, { name: /npm run typecheck/ }];
    await using screen = await timeline("step", true);
    await screen.getByRole("button", command).click();
    await expect.element(screen.getByText(wrong)).not.toBeInTheDocument();
    await screen.getByRole("button", fold).click();
    await expect.element(screen.getByText("exit 0")).not.toBeInTheDocument();
    await screen.getByRole("button", fold).click();
    await expect.element(screen.getByText("exit 0")).toBeVisible();
    await expect.element(screen.getByText(wrong)).not.toBeInTheDocument();
  });

  it("says to a screen reader what stands beside each line", async () => {
    const edit = { type: "file_change", fileName: "src/queue.ts", additions: 58, deletions: 0 };
    const lines = [item("chat", 5, edit as never), typecheck, runs("chat", 20, "npm test")];
    await using screen = await timeline("spoken", true, inTurn(lines));
    for (const name of [
      "Changed 1 file, src/queue.ts, 58 lines added, 0 removed",
      "Ran npm run typecheck, tool call failed, exit 2, 2s",
      "Ran npm test, exit 0, 2s",
    ]) {
      await expect.element(screen.getByRole("button", { name, exact: true })).toBeVisible();
    }
  });

  it("shows the whole line of an edit, also when its agent gave a long path", async () => {
    const folder = `/work/${"a-long-name/".repeat(9)}run`;
    const fileName = `${folder}/src/queue.ts`;
    const edit = { type: "file_change", fileName, additions: 58, deletions: 3 };
    await using screen = await timeline("long", true, inTurn([item("chat", 5, edit as never)]));
    const label = screen.getByText("Changed 1 file");
    await expect.element(label).toBeVisible();
    const { scrollWidth, clientWidth } = label.element();
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    const box = screen.container.firstElementChild?.getBoundingClientRect();
    const numbers = screen.getByText("−3").element().getBoundingClientRect();
    expect(numbers.right).toBeLessThanOrEqual(box?.right ?? 0);
    // From the folder of the step on, where the app knows it.
    const entry = { projectedItem: item("chat", 5, edit as never) } as never;
    expect(stepLabel("Changed 1 file", entry, false, folder)).toBe(
      "Changed 1 file, src/queue.ts, 58 lines added, 3 removed",
    );
  });

  it("says that a command ran, and what the agent called it once the line is open", async () => {
    const [test, refused] = ["npm test", "rm notes.txt"].map((input, at) => ({
      type: "command_execution",
      input,
      description: `Purpose ${at}`,
      exitCode: at === 0 ? 0 : undefined,
      ...(at === 0 ? {} : { status: "failed", toolNonExecutionKind: "user_rejected" }),
    }));
    const lines = [item("chat", 5, test as never), item("chat", 10, refused as never)];
    await using screen = await timeline("ran", true, inTurn(lines));
    const line = screen.getByRole("button", { name: /^Ran npm test/ });
    await expect.element(line).toBeVisible();
    await expect.element(screen.getByText("Purpose 0")).not.toBeVisible();
    await expect.element(screen.getByText(/Ran rm/)).not.toBeInTheDocument();
    await line.click();
    await expect.element(screen.getByText("Purpose 0").first()).toBeVisible();
    await expect.element(line).toHaveAccessibleName(/Purpose 0$/);
  });

  it("draws only what is in sight of 500 commands", async () => {
    const many = Array.from({ length: 500 }, (_, at) => runs("chat", at, `npm test ${at}`, at % 2));
    await using screen = await timeline("many", true, inTurn(many));
    await expect.element(screen.getByText("npm test 499").first()).toBeVisible();
    expect(screen.container.querySelectorAll("[data-work-entry-id]").length).toBeLessThan(120);
  });
});

it("stays folded in the person's own chat, also in the panel beside a drawing", async () => {
  await using screen = await stepChat("their own");
  const group = screen.getByText(/2 commands/);
  await expect.element(group).toBeVisible();
  await expect.element(screen.getByText(wrong)).not.toBeInTheDocument();
  // And its lines say what they say in the app.
  await group.click();
  await expect.element(screen.getByText("npm test", { exact: true })).toBeVisible();
  await expect.element(screen.getByText(/^Ran npm/)).not.toBeInTheDocument();
});

it("stays folded in a chat that belongs to no step", async () => {
  await using screen = await timeline("plain", false);
  const fold = screen.getByRole("button", { name: /^Worked/ });
  await expect.element(fold).toHaveAttribute("aria-expanded", "false");
  await fold.click();
  await expect.element(screen.getByText(/2 commands/)).toBeVisible();
  await expect.element(screen.getByText(wrong)).not.toBeInTheDocument();
});
