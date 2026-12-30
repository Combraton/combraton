// "Change the goal" of a draft: from its Plan to the start, and from there to the server or back.
import "../index.css";

import { CallsContext, HostContext, type OldDraft, plainDrawing, useStart } from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { projectId } from "@combraton/web/examples/story.ts";
import { StartPanel } from "@combraton/web/start-panel";
import { WorkPage } from "@combraton/web/work-page";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";

const button = (name: string) => page.getByRole("button", { name, exact: true });

// The Plan of an example, with the old drafts whose goal is to be changed.
async function draft(name: string) {
  const asked: OldDraft[] = [];
  const host = {
    ...fakeHost(() => undefined),
    changeGoal: (old: OldDraft) => void asked.push(old),
  };
  await page.viewport(1440, 900);
  const screen = await render(
    <HostContext value={host}>
      <CallsContext value={callsOf(name)}>
        <div className="flex h-[900px] flex-col bg-background text-foreground">
          <WorkPage workId={name} place={{ ...plainDrawing, whole: "plan" }} />
        </div>
      </CallsContext>
    </HostContext>,
  );
  return { asked, [Symbol.asyncDispose]: () => screen[Symbol.asyncDispose]() };
}

const old: OldDraft = {
  workId: "edit",
  projectId,
  title: "Retry failed pickup messages",
  goal: "Retry them",
  seen: 3,
  from: { kind: "agent", agent: "codex", model: "gpt-6-sol" },
};

// The start as the app shows it above the message box, for a new goal of `old`.
function Start({
  sent = [],
  onCancel = () => undefined,
  replaces = old,
}: {
  readonly sent?: unknown[];
  readonly onCancel?: () => void;
  readonly replaces?: typeof old | null;
}) {
  const createWork = async (input: unknown) => {
    sent.push(input);
    return { workId: "made" };
  };
  const { agents } = fakeHost(() => undefined);
  const box = { boxKey: "goal", createWork, agents, projectId, chatId: null, replaces };
  const start = useStart(box);
  const send = () => void start.draw({ goal: "Retry them twice", onlyText: true });
  return (
    <>
      <StartPanel
        projectId={projectId}
        start={start}
        onDraw={send}
        takesPlace={replaces ? { title: replaces.title, onCancel } : undefined}
      />
      <button type="button" onClick={send}>
        Send
      </button>
    </>
  );
}

describe("the button in the Plan of a draft", () => {
  it("goes to the start with the goal, the agent and the model of the old drawing", async () => {
    await using screen = await draft("edit");
    await button("Change the goal").click();
    const from = { kind: "agent", agent: "claude", model: "claude-opus-5-6" };
    await expect.poll(() => screen.asked).toMatchObject([{ workId: "edit", seen: 1, from }]);
    expect(screen.asked[0]?.goal).not.toBe("");
  });

  it("asks first when the drawing was changed by hand", async () => {
    await using screen = await draft("edit-by-hand");
    await button("Change the goal").click();
    const dialog = page.getByRole("dialog", { name: "Change the goal?" });
    await expect
      .element(dialog.getByText(/Your changes to the drawing stay in the archive\./))
      .toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    expect(screen.asked).toEqual([]);
    await button("Change the goal").click();
    await dialog.getByRole("button", { name: "Change the goal" }).click();
    await expect.poll(() => screen.asked).toMatchObject([{ workId: "edit-by-hand" }]);
  });

  it("is not there for a drawing that was made from a chat, where the person writes the goal", async () => {
    await using _screen = await draft("edit-from-chat");
    // The other buttons of the Plan are there, and the goal can be read.
    await expect.element(button("Change the name and the summary")).toBeVisible();
    await expect.element(button("Read the goal")).toBeVisible();
    await expect.element(button("Change the goal")).not.toBeInTheDocument();
  });

  it("is not there for a drawing that runs or ran, and the Plan says why an old one stays", async () => {
    for (const name of ["running", "done", "drawing"]) {
      await using _screen = await draft(name);
      await expect.element(page.getByRole("heading").first()).toBeVisible();
      await expect.element(button("Change the goal")).not.toBeInTheDocument();
    }
    await using _screen = await draft("edit-stays");
    await expect
      .element(page.getByText("“Send pickup messages” was changed in the meantime, so it stays."))
      .toBeVisible();
  });
});

describe("the start for a new goal", () => {
  it("says whose place it takes, and sends that with the old agent and model", async () => {
    const sent: unknown[] = [];
    let cancelled = 0;
    await using screen = await render(
      <HostContext value={fakeHost(() => undefined)}>
        <CallsContext value={callsOf("start")}>
          <Start sent={sent} onCancel={() => (cancelled += 1)} />
        </CallsContext>
      </HostContext>,
    );
    await expect
      .element(screen.getByText("This takes the place of “Retry failed pickup messages”."))
      .toBeVisible();
    await expect
      .element(screen.getByRole("combobox", { name: "Drawn by" }))
      .toHaveDisplayValue("Codex");
    await screen.getByRole("button", { name: "Send" }).click();
    await expect
      .poll(() => sent)
      .toMatchObject([
        { goal: "Retry them twice", from: old.from, replaces: { workId: "edit", seen: 3 } },
      ]);
    await screen.getByRole("button", { name: "Cancel" }).click();
    expect(cancelled).toBe(1);
  });

  it("begins with the old agent also where another one was chosen at the same box before", async () => {
    const start = (replaces: typeof old | null) => (
      <HostContext value={fakeHost(() => undefined)}>
        <CallsContext value={callsOf("start")}>
          <Start replaces={replaces} />
        </CallsContext>
      </HostContext>
    );
    await using screen = await render(start(null));
    const drawnBy = screen.getByRole("combobox", { name: "Drawn by" });
    await userEvent.selectOptions(drawnBy, "Codex");
    await userEvent.selectOptions(drawnBy, "Claude Code");
    await screen.rerender(start(old));
    await expect.element(drawnBy).toHaveDisplayValue("Codex");
    await screen.rerender(start(null));
    await expect.element(drawnBy).toHaveDisplayValue("Claude Code");
  });
});
