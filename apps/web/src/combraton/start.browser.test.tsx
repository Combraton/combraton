// What a person typed while starting a drawing is not lost: in dialogs, ways and the rules.
import "../index.css";

import type { Workflow } from "@combraton/drawing";
import { CallsContext, HostContext, type ProjectPage, useStart } from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { projectId } from "@combraton/web/examples/story.ts";
import { ProjectScreen } from "@combraton/web/project-screen";
import { StartPanel } from "@combraton/web/start-panel";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import chatView from "../components/ChatView.tsx?raw";

type Calls = ReturnType<typeof callsOf>;
const host = fakeHost(() => undefined);

function Project({ calls, at }: { readonly calls: Calls; readonly at: ProjectPage }) {
  return (
    <HostContext value={host}>
      <CallsContext value={calls}>
        <div className="flex h-[900px] flex-col overflow-auto bg-background text-foreground">
          <ProjectScreen projectId={projectId} page={at} />
        </div>
      </CallsContext>
    </HostContext>
  );
}

async function projectPage(calls: Calls, at: ProjectPage) {
  await page.viewport(1440, 900);
  return render(<Project calls={calls} at={at} />);
}

function Above({ goal }: { readonly goal: string }) {
  const { createWork } = callsOf("start");
  const start = useStart({
    boxKey: "above",
    createWork,
    agents: host.agents,
    projectId: "pickup",
    chatId: null,
  });
  return (
    <StartPanel projectId="pickup" start={start} onDraw={() => undefined} goalSoFar={() => goal} />
  );
}

// The panel with a button that sends a goal, as Send in the message box does.
function Sends({
  calls,
  agents = host.agents,
}: {
  readonly calls: Calls;
  readonly agents?: typeof host.agents;
}) {
  const start = useStart({
    boxKey: "sends",
    createWork: calls.createWork,
    agents,
    projectId: "pickup",
    chatId: null,
  });
  const send = () => void start.draw({ goal: "A status page", onlyText: true });
  return (
    <HostContext value={{ ...host, agents }}>
      <CallsContext value={calls}>
        <StartPanel projectId="pickup" start={start} onDraw={send} />
        <button type="button" onClick={send} disabled={start.sendOff !== null}>
          Send
        </button>
      </CallsContext>
    </HostContext>
  );
}

describe("who draws", () => {
  it("takes the chosen model with it, and the usual one again with another agent", async () => {
    const sent: unknown[] = [];
    const calls: Calls = {
      ...callsOf("start"),
      createWork: async ({ from }) => {
        sent.push(from);
        return { workId: "made" };
      },
    };
    await using screen = await render(<Sends calls={calls} />);
    const model = screen.getByRole("combobox", { name: "Model" });
    await expect.element(model).toHaveDisplayValue("The usual one (Claude Opus 5.6)");
    await userEvent.selectOptions(model, "Opus 5.6");
    await screen.getByRole("button", { name: "Send" }).click();
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Drawn by" }), "Codex");
    await expect.element(model).toHaveDisplayValue("The usual one (GPT-6 Sol)");
    await screen.getByRole("button", { name: "Send" }).click();
    await expect
      .poll(() => sent)
      .toEqual([
        { kind: "agent", agent: "claude", model: "claude-opus-5-6" },
        { kind: "agent", agent: "codex", model: null },
      ]);
  });
});

describe("who draws, later", () => {
  const kept = () => {
    const sent: unknown[] = [];
    const calls: Calls = {
      ...callsOf("start"),
      createWork: async ({ from }) => {
        sent.push(from);
        return { workId: "made" };
      },
    };
    return { sent, calls };
  };

  it("is still the chosen agent and model after a look at a template", async () => {
    await using screen = await render(<Sends {...kept()} />);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Drawn by" }), "Codex");
    const model = screen.getByRole("combobox", { name: "Model" });
    await userEvent.selectOptions(model, "GPT-6 Sol");
    await screen.getByText("Build, then review").first().click();
    await screen.getByText("Draw it for me").click();
    await expect
      .element(screen.getByRole("combobox", { name: "Drawn by" }))
      .toHaveDisplayValue("Codex");
    await expect.element(model).toHaveDisplayValue("GPT-6 Sol");
  });

  it("says that the chosen agent is not ready, and sends nothing to it", async () => {
    const { sent, calls } = kept();
    await using screen = await render(<Sends calls={calls} />);
    const drawnBy = screen.getByRole("combobox", { name: "Drawn by" });
    await userEvent.selectOptions(drawnBy, "Codex");
    const claude = host.agents.filter(({ agent }) => agent === "claude");
    await screen.rerender(<Sends calls={calls} agents={claude} />);
    await expect.element(drawnBy).toHaveDisplayValue("Codex (not ready)");
    await expect
      .element(screen.getByText("Codex is not ready. Choose another agent."))
      .toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    await userEvent.selectOptions(drawnBy, "Claude Code");
    await screen.getByRole("button", { name: "Send" }).click();
    await expect.poll(() => sent).toEqual([{ kind: "agent", agent: "claude", model: null }]);
  });

  // The message box is upstream's, so its Send button takes the reason from the chat.
  it("turns the Send button of the message box off with the same words", () => {
    expect(chatView).toContain("workflowStart.sendOff ??");
  });
});

describe("what was typed", () => {
  it("is still in the dialog of a template after Escape", async () => {
    await using screen = await projectPage(callsOf("templates"), "templates");
    await screen.getByRole("button", { name: "Use Build, then review" }).click();
    const what = screen.getByRole("textbox", { name: "What should be built?" });
    await userEvent.type(what, "A status page");
    await userEvent.keyboard("{Escape}");
    await expect.element(what).not.toBeInTheDocument();
    await screen.getByRole("button", { name: "Use Build, then review" }).click();
    await expect.element(what).toHaveValue("A status page");
  });

  it("stays in each way to a template, and no way opens while an agent writes", async () => {
    const calls = { ...callsOf("templates"), describeTemplate: () => new Promise<never>(() => {}) };
    await using screen = await projectPage(calls, "templates");
    await screen.getByRole("button", { name: "New template" }).click();
    await screen.getByRole("button", { name: "Describe it" }).click();
    const words = screen.getByRole("textbox", { name: /What is the template for/ });
    await userEvent.type(words, "Fix a reported bug");
    await screen.getByRole("button", { name: "Other ways" }).click();
    await screen.getByRole("button", { name: "Bring a file" }).click();
    const pasted = screen.getByRole("textbox", { name: "Or paste the text here" });
    await userEvent.type(pasted, "steps");
    await screen.getByRole("button", { name: "Other ways" }).click();
    await screen.getByRole("button", { name: "Describe it" }).click();
    await expect.element(words).toHaveValue("Fix a reported bug");
    await screen.getByRole("button", { name: "Close" }).click();
    await screen.getByRole("button", { name: "New template" }).click();
    await screen.getByRole("button", { name: "Describe it" }).click();
    await expect.element(words).toHaveValue("Fix a reported bug");
    await screen.getByRole("button", { name: "Write the template" }).click();
    await expect
      .element(screen.getByRole("button", { name: /Other ways\. An agent is writing/ }))
      .toBeDisabled();
    // Escape would throw away what the agent writes. "Close" is still there for who means it.
    await userEvent.keyboard("{Escape}{Escape}");
    await expect.element(words).toBeVisible();
    await screen.getByRole("button", { name: "Close" }).click();
    await expect.element(words).not.toBeInTheDocument();
  });

  it("keeps the rules typed while the text before them is being saved", async () => {
    let answer: () => void = () => undefined;
    const sent: string[] = [];
    const calls: Calls = {
      ...callsOf("rules"),
      saveDrawingRules: ({ text }) => {
        sent.push(text);
        return new Promise((resolve) => {
          answer = () => resolve({});
        });
      },
    };
    await using screen = await projectPage(calls, "rules");
    const rules = screen.getByRole("textbox", { name: /Your rules/ });
    await rules.fill("First");
    await screen.getByRole("button", { name: "Save" }).click();
    await userEvent.type(rules, " and more");
    await expect.element(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    answer();
    await expect.element(screen.getByText("Not saved yet.")).toBeVisible();
    await screen.rerender(<Project calls={calls} at="templates" />);
    await screen.rerender(<Project calls={calls} at="rules" />);
    await expect.element(rules).toHaveValue("First and more");
    expect(sent).toEqual(["First"]);
  });

  it("moves from the message box into the first question of a chosen template", async () => {
    await page.viewport(1440, 900);
    await using screen = await render(
      <HostContext value={host}>
        <CallsContext value={callsOf("start")}>
          <Above goal="A status page" />
        </CallsContext>
      </HostContext>,
    );
    // The radio button itself is out of sight: its card is what a person presses.
    await screen.getByText("Build, then review").click();
    await expect
      .element(screen.getByRole("textbox", { name: "What should be built?" }))
      .toHaveValue("A status page");
  });

  it("is not replaced by a file without a way back", async () => {
    await using screen = await projectPage(callsOf("templates"), "templates");
    await screen.getByRole("button", { name: "New template" }).click();
    await screen.getByRole("button", { name: "Bring a file" }).click();
    const pasted = screen.getByRole("textbox", { name: "Or paste the text here" });
    await pasted.fill("my own steps");
    const file = new File(["other steps"], "theirs.json");
    await userEvent.upload(screen.getByLabelText("Choose a file"), file);
    await expect
      .element(screen.getByText("theirs.json took the place of your text."))
      .toBeVisible();
    await expect.element(pasted).toHaveValue("other steps");
    await screen.getByRole("button", { name: "Bring my text back" }).click();
    await expect.element(pasted).toHaveValue("my own steps");
  });

  it("closes the dialog of a removed template before the list has caught up", async () => {
    const calls = { ...callsOf("templates"), removeTemplate: () => Promise.resolve({}) };
    await using screen = await projectPage(calls, "templates");
    await screen
      .getByRole("button", { name: /^Remove / })
      .first()
      .click();
    const remove = screen.getByRole("button", { name: "Remove it" });
    await remove.click();
    await expect.element(remove).not.toBeInTheDocument();
  });

  it("made from a drawing asks for what the person ticked, and for nothing else", async () => {
    const saved: Workflow[] = [];
    const calls: Calls = {
      ...callsOf("templates"),
      saveTemplate: ({ workflow }) => {
        saved.push(workflow);
        return Promise.resolve({ template: null, problems: [] });
      },
    };
    await using screen = await projectPage(calls, "templates");
    await screen.getByRole("button", { name: "New template" }).click();
    await screen.getByRole("button", { name: "From one of your workflows" }).click();
    const which = screen.getByRole("combobox", { name: "Which drawing?" });
    await which.selectOptions(which.getByRole("option").nth(1));
    const all = screen.getByRole("group", { name: "What is different each time?" });
    const tick = all.getByRole("checkbox", { name: /^npm / }).first();
    await expect.element(tick).not.toBeChecked();
    await tick.click();
    await screen.getByRole("button", { name: "Make a template of it" }).click();
    await screen.getByRole("button", { name: "Save template" }).click();
    await expect.poll(() => saved.length).toBe(1);
    const [blank, ...more] = saved[0]?.blanks ?? [];
    expect(more).toEqual([]);
    expect(blank?.example).toMatch(/^npm /);
    expect(JSON.stringify(saved[0]?.steps)).toContain(`"command":"{{${blank?.id}}}"`);
  });

  it("does not say there is no earlier drawing while the work is still on its way", async () => {
    const calls: Calls = { ...callsOf("templates"), watchAllWork: () => () => undefined };
    await using screen = await projectPage(calls, "templates");
    await screen.getByRole("button", { name: "New template" }).click();
    await screen.getByRole("button", { name: "From one of your workflows" }).click();
    await expect.element(screen.getByText("Loading your work…")).toBeVisible();
  });
});
