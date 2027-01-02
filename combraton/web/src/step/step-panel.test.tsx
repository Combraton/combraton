import type { RunView, WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { fakeHost } from "../../examples/fake-host.tsx";
import { callsOf } from "../../examples/fake-server.ts";
import { works } from "../../examples/works.ts";
import { CallsContext } from "../calls.ts";
import { HostContext } from "../host.ts";
import { plainDrawing } from "../work/reading.ts";
import { WorkScreen } from "../work/work-screen.tsx";
import { ChatTab, theWholeChat } from "./agent-body.tsx";
import { StepPlan } from "./step-plan.tsx";
import { AllSteps } from "./all-steps.tsx";
import { Changes } from "./details.tsx";
import { failingLine } from "./output.ts";

const work = (name: string): WorkView => {
  const found = works.get(name);
  if (!found) throw new Error(`There is no example "${name}".`);
  return found;
};

const panel = (of: WorkView, stepId: string) =>
  renderToStaticMarkup(
    <HostContext value={fakeHost(() => undefined)}>
      <CallsContext value={callsOf(of.workId)}>
        <WorkScreen
          work={of}
          place={{ ...plainDrawing, stepId }}
          onPlace={() => undefined}
          problem={null}
          plainChat={null}
        />
      </CallsContext>
    </HostContext>,
  );

const changeRun = (of: WorkView, change: (run: RunView) => Partial<RunView>): WorkView => ({
  ...of,
  runs: of.runs.map((run) => ({ ...run, ...change(run) })),
});

describe("the step panel", () => {
  it("shows an agent's own chat with the choice of its lines and a report to copy", () => {
    const page = panel(work("running"), "read");
    expect(page).toContain("The app shows its own chat here");
    for (const words of ["Everything", "Problems", "Messages only", "Copy for debugging"]) {
      expect(page).toContain(words);
    }
  });

  it("says after a step that writing to the agent does not change its result", () => {
    expect(panel(work("done"), "build")).toContain(
      "You can ask Codex about this. It does not change the result of the step.",
    );
    expect(panel(work("running"), "read")).not.toContain("does not change the result");
  });

  it("says why a step failed in its own words, and does not call what failed last the reason", () => {
    const failed = changeRun(work("stopped"), (run) => ({
      steps: run.steps.map((one) =>
        one.stepId === "build"
          ? { ...one, state: "failed", chatId: "failed-chat-build", line: "Codex is signed out." }
          : one,
      ),
    }));
    const page = panel(failed, "build");
    // The panel says it once, as what went wrong.
    expect(page).toMatch(/What went wrong\.<\/span> Codex is signed out\./);
    expect(page.split("<aside")[1]?.match(/Codex is signed out\./g)).toHaveLength(1);
    expect(page).toMatch(
      /aria-label="The last thing that failed in this chat" class="[^"]*bg-muted/,
    );
    expect(page).not.toMatch(/What went wrong\.<\/span> A command failed/);
    expect(page).toContain("A command failed with exit code 1");
    expect(page).toContain("expected 1 text message, got 2");
    expect(page).toContain("Go to it");
  });

  it("says of a check without a command that it has none yet", () => {
    const step = { kind: "check", id: "proof", name: "Prove it", after: [], command: " " } as const;
    const draft = work("draft");
    const workflow = { ...draft.workflow!, steps: [step] };
    expect(
      renderToStaticMarkup(<StepPlan step={step} workflow={workflow} values={{}} />),
    ).toContain("It has no command yet.");
  });

  it("shows the whole command of the check that comes after a step", () => {
    const { workflow } = work("draft");
    const step = workflow!.steps.find(({ id }) => id === "build")!;
    const command = "npm test -- orders payments && docker compose down";
    const proof = {
      kind: "check",
      id: "proof",
      name: "Prove it",
      after: ["build"],
      command,
    } as const;
    const steps = [
      step,
      proof,
      { ...proof, id: "later", after: ["proof"], command: "npm run all" },
    ];
    const page = renderToStaticMarkup(
      <HostContext value={fakeHost(() => undefined)}>
        <StepPlan step={step} workflow={{ ...workflow!, steps }} values={{}} />
      </HostContext>,
    );
    expect(page.replaceAll(/<[^>]*>/g, "")).toContain(
      `The check after it runs${command.replaceAll("&", "&amp;")}`,
    );
    expect(page).not.toContain("run all");
  });

  it("offers nothing to copy for a step that has not started", () => {
    expect(panel(work("stopped"), "review")).not.toContain("Copy for debugging");
  });

  it("never shows a result that was taken over as a green pass", () => {
    const reused = changeRun(work("done"), (run) => ({
      steps: run.steps.map((one) => (one.stepId === "tests" ? { ...one, reused: true } : one)),
    }));
    const page = panel(reused, "tests");
    expect(page).toContain("From the first path");
    expect(page).toContain("Taken over from the first path. It did not run here.");
    expect(page).not.toContain(">Passed<");
  });
});

describe("the line of an output that says what failed", () => {
  it("is the first with a mark with which test runners say so", () => {
    const passed = "✓ returns an error for a bad id\n  ✔ FAIL is a word it sends\n";
    expect(failingLine(`${passed}✗ sends twice\n  expected 1`)).toBe(2);
    expect(failingLine("ok 1 - reports FAIL\nnot ok 2 - restart")).toBe(1);
    expect(failingLine(" PASS  src/error.test.ts\n FAIL  test/queue.test.ts")).toBe(1);
    expect(failingLine("running\n   × does not send twice")).toBe(1);
    expect(failingLine("--- FAIL: TestSendsOnce (0.00s)")).toBe(0);
    expect(failingLine("test result: FAILED. 37 passed; 1 failed")).toBe(0);
  });

  it("is none without such a mark, rather than a line that only has a word for it", () => {
    expect(failingLine("error handling is ready\nexpected 200\n1 failed")).toBeNull();
    expect(failingLine("38 passed, 0 failed\n3×4 tiles drawn")).toBeNull();
  });
});

const problemsTab = (chatId: string) =>
  renderToStaticMarkup(
    <HostContext value={fakeHost(() => undefined)}>
      <ChatTab
        chatId={chatId}
        who="Codex"
        ended
        looking={{ ...theWholeChat, show: "problems" }}
        onLook={() => undefined}
      />
    </HostContext>,
  );

describe("the problems of a chat that is loaded in part", () => {
  it("does not say that nothing went wrong in the chat, and shows the chat to load more of", () => {
    expect(problemsTab("short-chat")).toContain("Nothing went wrong in this chat.");
    const part = problemsTab("long-chat");
    expect(part).toContain("Nothing went wrong in the part that is loaded.");
    expect(part).not.toContain("in this chat.");
    expect(part).toContain("Load earlier turns");
  });
});

describe("the changes of an earlier round", () => {
  // The server knows the files as they are now only, so their lines may be a later round's.
  it("names the files and shows none of their lines", () => {
    const files = [{ path: "src/queue.ts", how: "changed", patch: "+from round two" }] as const;
    const of = (earlier: boolean) =>
      renderToStaticMarkup(
        <HostContext value={fakeHost(() => undefined)}>
          <Changes files={files} earlier={earlier} />
        </HostContext>,
      );
    expect(of(true)).toContain("src/queue.ts");
    expect(of(true)).toContain("The files as they are now are under the newest round.");
    expect(of(true)).not.toContain("from round two");
    expect(of(false)).not.toContain("under the newest round");
  });
});

describe("the changes of a step", () => {
  const shown = (files: Parameters<typeof Changes>[0]["files"], isWorking: boolean) =>
    renderToStaticMarkup(
      <HostContext value={fakeHost(() => undefined)}>
        <Changes files={files} isWorking={isWorking} />
      </HostContext>,
    );

  it("does not say of a working step that it changed nothing, as if it were over", () => {
    expect(shown([], true)).toContain("This step has changed no files yet.");
    // React writes the ' of "project's" as a sign of its own.
    expect(shown([], false)).toContain("No file was changed in this project&#x27;s folder.");
  });

  it("does not call a file without lines a picture: it can be too large, or only moved", () => {
    const page = shown([{ path: "data.sql", how: "changed", patch: null }], false);
    expect(page).toContain("This file changed, but its lines cannot be shown here.");
    expect(page).not.toContain("Not a text file");
  });
});

describe("all steps", () => {
  it("gives no time to a step that was taken over, and does not call it not started", () => {
    const done = work("done");
    const [run] = done.runs;
    if (!run) throw new Error("The example has no run.");
    const taken = { startedAt: null, endedAt: null, reused: true };
    const steps = run.steps.map((one) => (one.stepId === "tests" ? { ...one, ...taken } : one));
    const page = renderToStaticMarkup(
      <HostContext value={fakeHost(() => undefined)}>
        <AllSteps work={done} run={{ ...run, steps }} openStepId={null} onOpen={() => undefined} />
      </HostContext>,
    );
    expect(page).toContain("From the first path");
    expect(page).not.toContain("Not started");
  });
});
