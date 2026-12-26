// What the person opened in the chat of a step stays open while its agent goes on.
import "../index.css";

import { MessageId, type OrchestrationV2Run, RunId } from "@combraton-base/contracts";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import { render } from "../../test/render";
import { ReadOnlyThreadTimeline } from "../components/chat/ReadOnlyThreadTimeline";
import { makeThreadProjectionFixture } from "../test-fixtures";
import { item, second, told } from "./runLog/fixtures/logExamples";
import { StepWorkContext } from "./StepWork";

const turn = RunId.make("turn");
const fixture = makeThreadProjectionFixture();
const begin = DateTime.makeUnsafe(second(0));
const run: OrchestrationV2Run = {
  id: turn,
  threadId: fixture.thread.id,
  ordinal: 1,
  providerInstanceId: fixture.thread.providerInstanceId,
  modelSelection: fixture.thread.modelSelection,
  providerThreadId: null,
  userMessageId: MessageId.make("chat told 0"),
  rootNodeId: null,
  activeAttemptId: null,
  status: "running",
  requestedAt: begin,
  startedAt: begin,
  completedAt: null,
  checkpointId: null,
  contextHandoffId: null,
};

type Line = ReturnType<typeof item>;
const command = (at: number, input: string, running = false): Line =>
  item("chat", at, {
    type: "command_execution",
    input,
    output: `printed by ${input}`,
    ...(running ? { status: "running", completedAt: null } : { exitCode: 0 }),
  });

/** An agent reads a file. */
const reads = (at: number): Line =>
  item("chat", at, {
    type: "dynamic_tool",
    toolName: "read_file",
    input: { path: `/repo/part${at}.ts` },
    output: `inside part ${at}`,
  });

// The chat of a step whose agent is at work, with these lines.
const chat = (name: string, lines: readonly Line[]) => (
  <div className="flex h-[700px] w-[560px] flex-col bg-card text-foreground">
    <StepWorkContext value>
      <ReadOnlyThreadTimeline
        threadKey={name}
        projection={{
          ...fixture,
          runs: [run],
          visibleTurnItems: [told("chat", 0, "Build the queue.", "app"), ...lines].map((one) => ({
            ...one,
            item: { ...one.item, runId: turn },
          })),
        }}
        historyControls={undefined}
        turnItemSource={{ detail: () => null as never }}
        attachmentUrls={() => new Map()}
        onImageExpand={() => undefined}
        onFileOpen={() => undefined}
        renderHtmlRender={() => null}
      >
        {() => null}
      </ReadOnlyThreadTimeline>
    </StepWorkContext>
  </div>
);

describe("a line that the person opened while the agent works", () => {
  it("stays open when the next command begins", async () => {
    await using screen = await render(chat("live", [command(10, "npm run build", true)]));
    await screen.getByRole("button", { name: "Running npm" }).click();
    await expect.element(screen.getByText("printed by npm run build")).toBeVisible();
    const next = [command(10, "npm run build"), command(20, "npm test", true)];
    await screen.rerender(chat("live", next));
    await expect.element(screen.getByRole("button", { name: "Running npm" })).toBeVisible();
    await expect.element(screen.getByText("printed by npm run build")).toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: /^Ran npm run build/ }))
      .toHaveAttribute("aria-expanded", "true");
    await expect.element(screen.getByText("printed by npm test")).not.toBeInTheDocument();
  });

  it("stays open and in sight when more small actions come", async () => {
    const [a, b, c, d] = [10, 20, 30, 40].map(reads) as [Line, Line, Line, Line];
    const last = command(60, "npm test", true);
    await using screen = await render(chat("small", [a, b, last]));
    const first = screen.getByRole("button", { name: /part10/ });
    await first.click();
    await expect.element(screen.getByText("inside part 10")).toBeVisible();
    await screen.rerender(chat("small", [a, b, c, d, last]));
    // The three that nobody opened do go together.
    await expect.element(screen.getByRole("button", { name: /\b3\b/ })).toBeVisible();
    await expect.element(screen.getByText("inside part 10")).toBeVisible();
    await expect.element(first).toHaveAttribute("aria-expanded", "true");
  });
});
