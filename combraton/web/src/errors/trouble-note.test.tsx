// oxlint-disable effecttsgo/global-date -- Plain dates with no Effect runtime.
import { redoSentence } from "@combraton/drawing";
import type { Pause, RunView, Trouble, WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { fakeHost } from "../../examples/fake-host.tsx";
import { callsOf } from "../../examples/fake-server.ts";
import { works } from "../../examples/works.ts";
import { CallsContext } from "../calls.ts";
import { HostContext } from "../host.ts";
import { RedoNote } from "./redo-note.tsx";
import { TroubleNote } from "./trouble-note.tsx";
import { couldNotStart, latestReset, nextSentence } from "./trouble-words.ts";

const workOf = (name: string): WorkView => {
  const found = works.get(name);
  if (!found) throw new Error(`There is no example "${name}".`);
  return found;
};

const paused = (name: string): { readonly run: RunView; readonly pause: Pause } => {
  const run = workOf(name).runs[0];
  if (!run?.pause) throw new Error(`"${name}" is not paused.`);
  return { run, pause: run.pause };
};

const note = (name: string) =>
  renderToStaticMarkup(
    <HostContext value={fakeHost(() => undefined)}>
      <CallsContext value={callsOf(name)}>
        <TroubleNote {...paused(name)} projectId="fernpost" />
      </CallsContext>
    </HostContext>,
  );

// The words of the buttons in their order, and which one is filled.
const buttons = (page: string) =>
  [...page.matchAll(/<button[^>]*class="([^"]*)"[^>]*>(.*?)<\/button>/g)].map(
    ([, look, inside]) => {
      const words = (inside ?? "").replace(/<[^>]*>/g, "");
      return look?.includes("bg-primary ") ? `*${words}` : words;
    },
  );

const examples: ReadonlyArray<readonly [string, Trouble, string, readonly string[]]> = [
  [
    "stopped",
    "youStopped",
    "Continue goes on where it stopped.",
    ["*Continue", "Redo with a note", "End the run"],
  ],
  [
    "stopped-check",
    "youStopped",
    "The check did not finish, so nothing is proved.",
    ["*Run the check again", "Go on without this proof", "Redo with a note", "End the run"],
  ],
  [
    "cut-off-check",
    "restarted",
    "The check did not finish, so nothing is proved.",
    ["*Run the check again", "Go on without this proof", "Redo with a note", "End the run"],
  ],
  [
    "signed-out",
    "signedOut",
    "Sign in to Codex in the settings, then press Continue.",
    ["*Sign in", "Continue", "Redo with a note", "End the run"],
  ],
  [
    "limit-reached",
    "limitReached",
    "The limit is reset at",
    ["*Continue", "Redo with a note", "End the run"],
  ],
  [
    "crashed",
    "crashed",
    "It was started again once by itself and broke off again.",
    ["*Continue", "Redo with a note", "End the run"],
  ],
  [
    "restarted",
    "restarted",
    "Continue goes on where the agent was.",
    ["*Continue", "Redo with a note", "End the run"],
  ],
  [
    "agent-failed",
    "agentFailed",
    "Open the step to see what went wrong.",
    ["*Continue", "Redo with a note", "End the run"],
  ],
  [
    "no-result",
    "noResult",
    "Redo it with a note that says what you want back.",
    ["*Redo with a note", "Continue", "End the run"],
  ],
  ["folder-gone", "folderMissing", "End the run and start the work again.", ["*End the run"]],
  [
    "prepare-failed",
    "prepareFailed",
    "If the command is wrong, change it.",
    ["Change the command", "*Try again", "End the run"],
  ],
  [
    "check-not-run",
    "checkFailed",
    "A program that the command needs was not found, so nothing is proved.",
    ["*Run the check again", "Redo with a note", "Go on without this proof", "End the run"],
  ],
  [
    "failed",
    "loopLimit",
    "Your note goes to the agent before this check.",
    ["*Redo with a note", "Go on without this proof", "End the run"],
  ],
];

describe("why a run stands still", () => {
  it.each(examples)("says what to do next for %s", (name, why, next, words) => {
    expect(paused(name).pause.why).toBe(why);
    const page = note(name);
    expect(page).toContain(paused(name).pause.text.replaceAll('"', "&quot;"));
    expect(page).toContain(next);
    expect(buttons(page)).toEqual(words);
  });

  it("does not speak of Continue where it is not offered, as after a merge that was cut off", () => {
    const { pause } = paused("stopped");
    const facts = { agent: null, unproved: null, resetsAt: null, now: 0 };
    expect(nextSentence(pause, facts)).toBe("Continue goes on where it stopped.");
    expect(nextSentence({ ...pause, actions: ["end"] }, facts)).toBe(null);
  });

  it("asks for the key of MiniMax, which has no sign-in", () => {
    const { run, pause } = paused("signed-out");
    const steps = run.workflow.steps.map((step) =>
      "agent" in step ? { ...step, agent: "minimax" as const } : step,
    );
    const page = renderToStaticMarkup(
      <HostContext value={fakeHost(() => undefined)}>
        <CallsContext value={callsOf("signed-out")}>
          <TroubleNote
            run={{ ...run, workflow: { ...run.workflow, steps } }}
            pause={pause}
            projectId="fernpost"
          />
        </CallsContext>
      </HostContext>,
    );
    expect(page).toContain("Enter the key again in the settings, then press Continue.");
    expect(buttons(page)).toEqual([
      "*Open the settings",
      "Continue",
      "Redo with a note",
      "End the run",
    ]);
  });

  it("speaks of no limit when MiniMax is only busy", () => {
    const text = 'MiniMax is busy. Try again in a few minutes. MiniMax says: "rate limit (1002)"';
    const pause = { ...paused("limit-reached").pause, text };
    const facts = { agent: "minimax", unproved: null, resetsAt: null, now: 0 } as const;
    expect(nextSentence(pause, facts)).toBe("Press Continue in a few minutes.");
  });

  it("shows what a failed command printed", () => {
    expect(note("prepare-failed")).toContain("npm error code ERESOLVE");
    expect(note("check-not-run")).toContain("pnpm: command not found");
  });

  it("knows a command that the shell could not run, by the code it ended with", () => {
    const ran = (why: Trouble, exitCode: number | null) =>
      couldNotStart({ ...paused("failed").pause, why, exitCode, output: "x" });
    // Not found, not allowed, and not found on Windows.
    for (const code of [127, 126, 9009]) {
      expect([ran("checkFailed", code), ran("loopLimit", code)]).toEqual([true, true]);
    }
    expect([ran("checkFailed", 1), ran("loopLimit", null)]).toEqual([false, false]);
    expect(ran("agentFailed", 127)).toBe(false);
  });

  it("says of a program what the code says, and of nothing more that it never ran", () => {
    const said = (exitCode: number | null, output: string) => {
      const pause = { ...paused("check-not-run").pause, exitCode, output };
      return nextSentence(pause, { agent: null, unproved: "check", resetsAt: null, now: 0 });
    };
    const wrong =
      "Is the command wrong? It cannot be changed in this work. End the run and start a new workflow with the right command.";
    expect(said(127, "first part ran")).toBe(
      `A program that the command needs was not found, so nothing is proved. Install it and run the check again, or send it back with a note. ${wrong}`,
    );
    expect(said(126, "")).toBe(
      `A program that the command needs could not be run, so nothing is proved. Install it and run the check again, or send it back with a note. ${wrong}`,
    );
    const never = said(null, "The command could not run. No shell.");
    expect(never).toContain("did not start");
    expect(never).toContain(wrong);
  });

  // What stands below the server's sentence and on the buttons, for a problem of our own.
  const ourOwn = (why: Trouble, text: string) => {
    const run = workOf("prepare-failed").runs[0]!;
    const pause = { ...paused("prepare-failed").pause, why, text, output: null };
    return renderToStaticMarkup(
      <HostContext value={fakeHost(() => undefined)}>
        <CallsContext value={callsOf("prepare-failed")}>
          <TroubleNote run={run} pause={pause} projectId="fernpost" />
        </CallsContext>
      </HostContext>,
    );
  };

  it.each([
    ["prepareFailed", "Not all files could be written into the folder of the run."],
    ["restarted", "Combraton lost sight of this run."],
  ] as const)("talks of no command when none printed anything: %s", (why, text) => {
    const page = ourOwn(why, text);
    expect(page).toContain("Try again, or end the run.");
    expect(page).not.toContain("command");
    expect(page).not.toContain("where the agent was");
    expect(buttons(page)).toEqual(["*Try again", "End the run"]);
  });

  it("takes the reset time from the last thing the agent told, never from an older one", () => {
    const told = (resetsAt: string | null) => ({
      kind: "told" as const,
      subject: "Limit",
      exitCode: null,
      output: null,
      resetsAt,
    });
    const command = { ...told(null), kind: "command" as const };
    expect(latestReset([told("2026-12-24T10:00:00.000Z"), command])).toBe(
      "2026-12-24T10:00:00.000Z",
    );
    expect(latestReset([told("2026-12-24T10:00:00.000Z"), told(null), command])).toBeNull();
  });

  it("says when a usage limit ends, on another day with the date, and when it has ended", () => {
    const { pause } = paused("limit-reached");
    const at = (resetsAt: string | null, now: string) =>
      nextSentence(pause, { agent: "codex", unproved: null, resetsAt, now: Date.parse(now) });
    const reset = new Date(2026, 11, 26, 9, 0).toISOString();
    expect(at(reset, new Date(2026, 11, 26, 7, 0).toISOString())).toBe(
      "The limit is reset at 09:00. Press Continue then.",
    );
    expect(at(reset, new Date(2026, 11, 24, 7, 0).toISOString())).toBe(
      "The limit is reset at 09:00 on 26 Dec. Press Continue then.",
    );
    expect(at(reset, new Date(2026, 11, 27).toISOString())).toBe(
      "The limit has been reset. Press Continue.",
    );
    expect(at(null, reset)).toBe("Press Continue when the limit is reset.");
  });
});

const redo = (stepId: string, why: Trouble) =>
  redoSentence(workOf("failed").workflow?.steps ?? [], { stepId, why });

describe("what another try does to the files, said before the click", () => {
  it("warns that they go back, for a step that changes files", () => {
    expect(redo("build", "agentFailed")).toBe(
      "The files go back to how they were before this step. What you changed in the run's folder since then goes too.",
    );
  });

  it("says that a check, a review and a step that only reads run on the files as they are", () => {
    for (const stepId of ["tests", "review", "read"]) {
      const sentence = redo(stepId, "checkFailed");
      expect(sentence).toContain("on the files as they are");
      expect(sentence).not.toContain("go back");
    }
  });

  it("does not send the note to the agent before a review that did not end", () => {
    expect(redo("review", "noResult")).toBe("The review runs again with your note.");
  });

  it("stands where the note is written, and belongs to it for a screen reader", () => {
    const page = renderToStaticMarkup(
      <RedoNote
        effect={redo("build", "agentFailed")}
        off={false}
        onRedo={() => undefined}
        onCancel={() => undefined}
      />,
    );
    const id = /aria-describedby="([^"]+)"/.exec(page)?.[1];
    expect(page).toContain(`<p id="${id}"`);
    expect(page.indexOf("The files go back")).toBeLessThan(page.indexOf("Redo the step"));
  });
});
