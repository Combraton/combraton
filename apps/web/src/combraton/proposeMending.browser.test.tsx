// A broken rule that no single step mends: an agent proposes a change, and only the person applies it.
import type { Calls, Host } from "@combraton/web";
import { circleDraft } from "@combraton/web/examples/edit.ts";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { fails } from "@combraton/web/examples/lane.ts";
import { liveDraft } from "@combraton/web/examples/live-draft.ts";
import { mender } from "@combraton/web/examples/live-mender.ts";
import { useSyncExternalStore } from "react";
import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { fakeTimers } from "../../test/render";
import { liveExample, openPlan } from "./liveExample";
import { aSecond } from "./oneCommand";

const button = (name: string) => page.getByRole("button", { name, exact: true });
const proposal = page.getByRole("region", { name: "A proposed change" });
const plan = { whole: "plan" } as const;

// At once, so that no time to read goes by while the test looks for the button.
const pressesApply = () => (button("Apply").element() as HTMLButtonElement).click();

// A drawing of its own for each test. The agent answers when `answer` is called.
function circle(calls: Partial<Calls> = {}, host: Partial<Host> = {}) {
  let answer: () => void = () => undefined;
  mender.isReady = () => new Promise((resolve) => (answer = () => resolve(undefined)));
  const server = liveDraft(circleDraft);
  const sent: { readonly call: string; readonly input: unknown }[] = [];
  const example = liveExample(
    "edit-circle",
    () => ({
      ...server,
      askWorkflow: (input) => {
        sent.push({ call: "askWorkflow", input });
        return server.askWorkflow!(input);
      },
      applyProposal: (input) => {
        sent.push({ call: "applyProposal", input });
        return server.applyProposal!(input);
      },
      ...calls,
    }),
    { host },
  );
  return { sent, show: example.show, answer: () => answer() };
}

interface ChatTurn {
  readonly id: string;
  readonly isOver: boolean;
}

/** The newest turn of the chat, which a test can let go on while the page stays open. */
function liveTurn(first: ChatTurn) {
  let turn = first;
  const told = new Set<() => void>();
  const listen = (tell: () => void) => {
    told.add(tell);
    return () => void told.delete(tell);
  };
  const now = () => turn;
  const ChatTurnOf: Host["ChatTurnOf"] = ({ children }) =>
    children(useSyncExternalStore(listen, now));
  const becomes = (next: ChatTurn) => {
    turn = next;
    for (const tell of told) tell();
  };
  return { ChatTurnOf, becomes };
}

/** Asks for a proposal and lets the agent hand it in. */
async function proposed({ answer }: { readonly answer: () => void }) {
  await button("Propose a mending").click();
  await expect.element(page.getByText(/is at work in the chat/)).toBeVisible();
  answer();
  await button("Read it in the chat").first().click();
  await expect.element(button("Apply")).toBeVisible();
}

describe("a rule that the whole drawing breaks", () => {
  it("is asked of an agent once, which changes nothing by itself", async () => {
    const drawing = circle();
    await using _screen = await drawing.show(plan);
    await expect.element(page.getByText(/wait for each other in a circle/).first()).toBeVisible();
    await expect.element(page.getByText(/Claude Code does it\. You see it before/)).toBeVisible();
    await button("Propose a mending").dblClick();
    await expect.element(page.getByText(/Claude Code is at work in the chat/)).toBeVisible();
    expect(drawing.sent).toMatchObject([
      { call: "askWorkflow", input: { by: { agent: "claude", model: null } } },
    ]);
    drawing.answer();
    await expect.element(page.getByText("Claude Code proposed a change.")).toBeVisible();
    // Its box is in the chat alone, and the Plan leads there.
    await expect.element(proposal).not.toBeInTheDocument();
    await expect.element(page.getByText(/wait for each other in a circle/).first()).toBeVisible();
    await button("Read it in the chat").click();
    await expect.element(proposal.getByText(/Nothing has changed yet/)).toBeVisible();
    expect(drawing.sent).toHaveLength(1);
  });

  it("is asked with the same id again after a failure, and with another one after an answer", async () => {
    let isRefused = true;
    const own = liveDraft(circleDraft);
    const ids: (string | undefined)[] = [];
    const drawing = circle({
      ...own,
      askWorkflow: (input) => {
        ids.push(input.questionId);
        if (!isRefused) return own.askWorkflow!(input);
        isRefused = false;
        return fails("The chat could not be reached.", "Try again.", "failed")();
      },
    });
    await using _screen = await drawing.show(plan);
    await button("Propose a mending").click();
    await expect.element(page.getByText(/The chat could not be reached/)).toBeVisible();
    await proposed(drawing);
    expect(ids[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(ids[1]).toBe(ids[0]);
    await button("Discard").click();
    await openPlan();
    await button("Propose a mending").click();
    await expect.poll(() => ids).toHaveLength(3);
    expect(ids[2]).not.toBe(ids[0]);
  });

  it("is mended by Apply, but only when its command was read, and Undo takes it back", async () => {
    using _time = fakeTimers();
    const drawing = circle();
    await using _screen = await drawing.show(plan, 1152, 1900);
    await proposed(drawing);
    pressesApply();
    await expect.element(proposal.getByText(/Read all of it first/)).toBeVisible();
    expect(drawing.sent).toHaveLength(1);
    aSecond();
    pressesApply();
    await expect.element(proposal).not.toBeInTheDocument();
    await openPlan();
    await expect.element(page.getByText(/wait for each other in a circle/)).not.toBeInTheDocument();
    expect(drawing.sent.at(-1)).toMatchObject({ call: "applyProposal" });
    await expect.element(page.getByText(/changed somewhere else/)).not.toBeInTheDocument();
    await button("Undo").click();
    await expect.element(page.getByText(/wait for each other in a circle/).first()).toBeVisible();
  });

  it("goes away with Discard, and can be asked again", async () => {
    const drawing = circle();
    await using _screen = await drawing.show(plan);
    await proposed(drawing);
    await button("Discard").click();
    await expect.element(proposal).not.toBeInTheDocument();
    await openPlan();
    await expect.element(button("Propose a mending")).toBeEnabled();
  });

  it("says at its place why it was not applied, and reads the proposal again", async () => {
    using _time = fakeTimers();
    let reads = 0;
    const own = liveDraft(circleDraft);
    const drawing = circle({
      ...own,
      showProposal: (input) => {
        reads += 1;
        return own.showProposal!(input);
      },
      applyProposal: fails("It is another one by now.", "Read it again.", "notNow"),
    });
    await using _screen = await drawing.show(plan, 1152, 1900);
    await proposed(drawing);
    pressesApply();
    await expect.element(proposal.getByText(/Read all of it first/)).toBeVisible();
    aSecond();
    const before = reads;
    pressesApply();
    await expect.element(proposal.getByText(/It is another one by now/)).toBeVisible();
    await expect.poll(() => reads).toBeGreaterThan(before);
    await expect.element(button("Apply")).toBeEnabled();
  });
});

describe("who proposes", () => {
  const { agents } = fakeHost(() => undefined);
  const only = (names: readonly string[]) => agents.filter(({ agent }) => names.includes(agent));

  it("is never Gemini, and without another agent a sentence says what is needed", async () => {
    const drawing = circle({}, { agents: only(["gemini"]) });
    await using _screen = await drawing.show(plan);
    await expect.element(page.getByText(/when Claude Code or Codex is ready/)).toBeVisible();
    await expect.element(button("Propose a mending")).not.toBeInTheDocument();
  });

  it("is Codex where Claude Code is not ready", async () => {
    const drawing = circle({}, { agents: only(["gemini", "codex"]) });
    await using _screen = await drawing.show(plan);
    await expect.element(page.getByText(/Codex does it\./)).toBeVisible();
    await button("Propose a mending").click();
    expect(drawing.sent).toMatchObject([{ input: { by: { agent: "codex" } } }]);
  });
});

describe("from the open step", () => {
  it("is asked there too, and what comes back is read in the chat", async () => {
    const drawing = circle();
    await using _screen = await drawing.show({ stepId: "plan" });
    await button("Propose a mending").click();
    drawing.answer();
    await button("Read it in the chat").click();
    await expect.element(proposal).toBeVisible();
  });

  it("says when the agent answered and proposed nothing", async () => {
    let turn = { id: "before", isOver: true };
    const drawing = circle({}, { ChatTurnOf: ({ children }) => children(turn) });
    const screen = await drawing.show({ stepId: "plan" });
    await button("Propose a mending").click();
    await expect.element(page.getByText(/is at work in the chat/)).toBeVisible();
    turn = { id: "after", isOver: true };
    await screen[Symbol.asyncDispose]();
    await using _again = await drawing.show({ stepId: "plan" });
    await expect.element(page.getByText(/answered, and proposed nothing/)).toBeVisible();
    await expect.element(button("Propose a mending")).toBeEnabled();
  });

  it("can be asked anew once the agent answered a question that had arrived without a word", async () => {
    const own = liveDraft(circleDraft);
    const ids: (string | undefined)[] = [];
    const chat = liveTurn({ id: "before", isOver: true });
    const lost = fails("The connection was lost.", "Try again.", "failed");
    const drawing = circle(
      {
        ...own,
        askWorkflow: async (input) => {
          const wasThere = ids.includes(input.questionId);
          ids.push(input.questionId);
          if (wasThere) return { chatId: "workflow-chat:example", wasThere };
          await own.askWorkflow!(input);
          return lost();
        },
      },
      { ChatTurnOf: chat.ChatTurnOf },
    );
    await using _screen = await drawing.show({ stepId: "plan" });
    await button("Propose a mending").click();
    await expect.element(page.getByText(/The connection was lost/)).toBeVisible();
    chat.becomes({ id: "its answer", isOver: true });
    await button("Propose a mending").click();
    await expect.element(page.getByText(/answered, and proposed nothing/)).toBeVisible();
    expect(ids[1]).toBe(ids[0]);
    // The next press is a new question.
    await button("Propose a mending").click();
    await expect.poll(() => ids).toHaveLength(3);
    expect(ids[2]).not.toBe(ids[0]);
  });

  it("waits for its own answer when the first try never arrived", async () => {
    const own = liveDraft(circleDraft);
    let isLost = true;
    const chat = liveTurn({ id: "before", isOver: true });
    const drawing = circle(
      {
        ...own,
        askWorkflow: (input) => {
          if (!isLost) return own.askWorkflow!(input);
          isLost = false;
          return fails("The connection was lost.", "Try again.", "failed")();
        },
      },
      { ChatTurnOf: chat.ChatTurnOf },
    );
    await using _screen = await drawing.show({ stepId: "plan" });
    await button("Propose a mending").click();
    await expect.element(page.getByText(/The connection was lost/)).toBeVisible();
    // The answer to something else that was asked in the chat meanwhile.
    chat.becomes({ id: "another", isOver: true });
    await button("Propose a mending").click();
    await expect.element(page.getByText(/Claude Code is at work in the chat/)).toBeVisible();
    chat.becomes({ id: "its answer", isOver: true });
    await expect.element(page.getByText(/answered, and proposed nothing/)).toBeVisible();
  });
});
