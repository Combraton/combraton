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

  it("says what went wrong in a failed step, with the end of the output and a way there", () => {
    const failed = changeRun(work("stopped"), (run) => ({
      steps: run.steps.map((one) =>
        one.stepId === "build"
          ? { ...one, state: "failed", chatId: "failed-chat-build", line: "" }
          : one,
      ),
    }));
    const page = panel(failed, "build");
    expect(page).toContain("What went wrong.");
    expect(page).toContain("A command failed with exit code 1");
    expect(page).toContain("expected 1 text message, got 2");
    expect(page).toContain("Go to it");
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
  it("is the first one with a word or mark for it", () => {
    expect(failingLine("running 38 tests\n✓ sends once\n✗ sends twice\n  expected 1")).toBe(2);
    expect(failingLine("ok 1\nnot ok 2 - restart")).toBe(1);
    expect(failingLine("error TS2304: Cannot find name")).toBe(0);
  });

  it("is none when a count says that nothing failed", () => {
    expect(failingLine("38 passed, 0 failed\ndone")).toBeNull();
  });
});
