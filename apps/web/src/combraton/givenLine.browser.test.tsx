// What came from the memory of the project is said in the chat, and a click shows it.
import "../index.css";
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import { EnvironmentId, RunId, ThreadId } from "@combraton-base/contracts";
import type { Calls } from "@combraton/web";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import type { ComponentProps } from "react";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { callsFor } from "./calls";
import { KnownChat } from "./knownChat";
import { aMoment } from "./liveExample";
import { asked, says, told } from "./runLog/fixtures/logExamples";
import { StepChat } from "./StepChat";

// The line stands only below the very words that the server says its agent was told.
const { brief } = await callsOf("agent-failed").stepDetails({
  runId: "agent-failed-run",
  stepId: "build",
  round: 1,
});
if (brief === null) throw new Error("The example has no brief.");
const turn = RunId.make("turn");
const step = "agent-failed-chat-build";

// Each has a server of its own, because the work of a server is kept.
let servers = 0;
async function show({
  chatId = step,
  lines,
  calls = {},
  filter = {},
}: {
  readonly chatId?: string;
  readonly lines: readonly ReturnType<typeof told>[];
  readonly calls?: Partial<Calls>;
  readonly filter?: Partial<ComponentProps<typeof StepChat>>;
}) {
  const here = EnvironmentId.make(`given-${(servers += 1)}`);
  const base = callsOf("agent-failed");
  const details: unknown[] = [];
  Object.assign(callsFor(here), base, {
    stepDetails: (input) => {
      details.push(input);
      return base.stepDetails(input);
    },
    ...calls,
  } satisfies Partial<Calls>);
  const items = lines.map((one) => ({ ...one, item: { ...one.item, runId: turn } }));
  const screen = await render(
    <div className="flex h-[700px] w-[560px] flex-col">
      <KnownChat threadRef={scopeThreadRef(here, ThreadId.make(chatId))} items={items}>
        <StepChat environmentId={here} chatId={chatId} show="everything" readOnly {...filter} />
      </KnownChat>
    </div>,
  );
  await expect.element(screen.getByText("The queue is there.")).toBeVisible();
  return { screen, details };
}

const said = says(step, 90, "The queue is there.");
const line = /^Given \d+ notes? from memory$/;

describe("the chat of a step that was given notes", () => {
  it("says how many below its brief, and a click shows them", async () => {
    const shown = await show({ lines: [told(step, 0, brief, "app"), said] });
    await using screen = shown.screen;
    const given = screen.getByRole("button", { name: "Given 3 notes from memory" });
    await expect.element(given).toHaveAttribute("aria-expanded", "false");
    (given.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expect
      .element(screen.getByText(/^All pickup messages go through src\/notify\/send\.ts\./))
      .toBeVisible();
    await expect.element(screen.getByText("May be out of date.")).toBeVisible();
    await given.click();
    await expect.element(screen.getByText("May be out of date.")).not.toBeInTheDocument();
    expect(shown.details).toEqual([{ runId: "agent-failed-run-1", stepId: "build", round: 1 }]);
  });

  it("breaks a word that is longer than the chat is wide", async () => {
    const base = callsOf("agent-failed");
    const long = `src/${"notifyAndSendAgain".repeat(12)}queue.ts`;
    const stepDetails: Calls["stepDetails"] = async (input) => {
      const details = await base.stepDetails(input);
      return { ...details, memoryGiven: [{ ...details.memoryGiven[0]!, text: long }] };
    };
    const shown = await show({
      lines: [told(step, 0, brief, "app"), said],
      calls: { stepDetails },
    });
    await using screen = shown.screen;
    await screen.getByRole("button", { name: line }).click();
    const note = screen.getByText(/notifyAndSendAgain/);
    await expect.element(note).toBeVisible();
    const right = (of: Element) => {
      const words = document.createRange();
      words.selectNodeContents(of);
      return words.getBoundingClientRect().right;
    };
    expect(right(note.element())).toBeLessThan(
      screen.container.firstElementChild!.getBoundingClientRect().right,
    );
  });

  it("stays where it is when a click opens it above a long chat", async () => {
    const talk = Array.from({ length: 12 }, (_, at) => says(step, at + 1, `Part ${at} is done.`));
    const shown = await show({ lines: [told(step, 0, brief, "app"), ...talk, said] });
    await using screen = shown.screen;
    const given = screen.getByRole("button", { name: line });
    await expect.poll(() => given.query()).not.toBe(null);
    given.element().scrollIntoView({ block: "center" });
    await aMoment();
    const top = () => Math.round(given.element().getBoundingClientRect().top);
    const before = top();
    (given.element() as HTMLElement).click();
    await expect.element(screen.getByText("May be out of date.")).toBeVisible();
    await aMoment();
    expect(Math.abs(top() - before)).toBeLessThan(4);
  });

  it("says nothing at a message that is not word for word that brief", async () => {
    const other = told(step, 0, "Another task.", "app");
    const copied = told(step, 4, brief, "person");
    const shown = await show({ lines: [other, copied, said] });
    await using screen = shown.screen;
    await expect.poll(() => shown.details.length).toBe(1);
    await aMoment();
    await expect.element(screen.getByText(line)).not.toBeInTheDocument();
  });

  it("says nothing when it was given none", async () => {
    const base = callsOf("agent-failed");
    const stepDetails: Calls["stepDetails"] = async (input) => ({
      ...(await base.stepDetails(input)),
      memoryGiven: [],
    });
    const shown = await show({
      lines: [told(step, 0, brief, "app"), said],
      calls: { stepDetails },
    });
    await using screen = shown.screen;
    await aMoment();
    await expect.element(screen.getByText(line)).not.toBeInTheDocument();
  });

  it("leaves it out when only the messages are asked for", async () => {
    const lines = [told(step, 0, brief, "app"), said];
    const shown = await show({ lines, filter: { show: "messages" } });
    await using screen = shown.screen;
    await expect.poll(() => shown.details.length).toBe(1);
    await aMoment();
    await expect.element(screen.getByText(line)).not.toBeInTheDocument();
  });
});

describe("a chat that belongs to no step", () => {
  it("asks nothing, and shows what the agent looked up itself", async () => {
    const lines = [
      told("alone", 0, brief, "person"),
      asked("alone", 3, "how are messages sent"),
      says("alone", 9, "The queue is there."),
    ];
    const shown = await show({ chatId: "alone", lines });
    await using screen = shown.screen;
    const looked = screen.getByRole("button", { name: "Looked up memory: how are messages sent" });
    await looked.click();
    await expect.element(screen.getByText("1. Decision: Use Postgres only.")).toBeVisible();
    expect(shown.details).toEqual([]);
  });
});
