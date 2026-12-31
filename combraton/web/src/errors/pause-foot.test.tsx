// oxlint-disable effecttsgo/global-date -- Plain dates with no Effect runtime.
import type { Pause, RunView, Trouble, WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { fakeHost } from "../../examples/fake-host.tsx";
import { callsOf } from "../../examples/fake-server.ts";
import { works } from "../../examples/works.ts";
import { CallsContext } from "../calls.ts";
import { HostContext } from "../host.ts";
import { PauseFoot } from "./pause-foot.tsx";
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
        <PauseFoot {...paused(name)} projectId="fernpost" />
      </CallsContext>
    </HostContext>,
  );

// The words of the buttons in their order, and which one is filled. The first one only folds them.
const buttons = (page: string) =>
  [...page.matchAll(/<button[^>]*class="([^"]*)"[^>]*>(.*?)<\/button>/g)]
    .map(([, look, inside]) => {
      const words = (inside ?? "").replace(/<[^>]*>/g, "");
      return look?.includes("bg-primary ") ? `*${words}` : words;
    })
    .filter((words) => words !== "Hide" && words !== "Decide");

// Beside each of these its row says what it does: go on without the proof, and end the run.
const rows = ["Go on", "End"];
const goesOn = ["*Continue", "Redo with a note", "End the run"];

const examples: ReadonlyArray<readonly [string, Trouble, string, readonly string[]]> = [
  ["stopped", "youStopped", "Continue goes on where it stopped.", goesOn],
  [
    "stopped-check",
    "youStopped",
    "The check did not finish, so nothing is proved.",
    ["*Run again", ...rows, "Send it back with this note"],
  ],
  [
    "cut-off-check",
    "restarted",
    "The check did not finish, so nothing is proved.",
    ["*Run again", ...rows, "Send it back with this note"],
  ],
  [
    "signed-out",
    "signedOut",
    "Sign in to Codex in the settings, then press Continue.",
    ["*Sign in", "Continue", "Redo with a note", "End the run"],
  ],
  ["limit-reached", "limitReached", "The limit is reset at", goesOn],
  ["crashed", "crashed", "It was started again once by itself and broke off again.", goesOn],
  ["restarted", "restarted", "Continue goes on where the agent was.", goesOn],
  ["agent-failed", "agentFailed", "Continue tries again.", goesOn],
  [
    "no-result",
    "noResult",
    "Redo it with a note that says what you want back.",
    ["*Redo with a note", "Continue", "End the run"],
  ],
  [
    "too-long",
    "agentFailed",
    "Continue counts the letters again, and starts the step only when they fit.",
    ["*Continue", "End the run"],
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
    ["*Run again", ...rows, "Send it back with this note"],
  ],
  [
    "failed",
    "loopLimit",
    "The last lines go with it.",
    ["*Send it back with this note", "Run again", ...rows],
  ],
  [
    "loop-disagrees",
    "loopLimit",
    "What the review wants goes with it.",
    ["*Send it back with this note", "Run again", ...rows],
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

  it("says that a run goes on without a step that was too long and is taken out since", () => {
    const facts = { agent: null, unproved: null, resetsAt: null, now: 0 };
    expect(nextSentence({ ...paused("too-long").pause, stepId: null }, facts)).toBe(
      "This step is not in the workflow any more. Continue goes on without it.",
    );
  });

  it("asks for the key of MiniMax, which has no sign-in", () => {
    const { run, pause } = paused("signed-out");
    const steps = run.workflow.steps.map((step) =>
      "agent" in step ? { ...step, agent: "minimax" as const } : step,
    );
    const page = renderToStaticMarkup(
      <HostContext value={fakeHost(() => undefined)}>
        <CallsContext value={callsOf("signed-out")}>
          <PauseFoot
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
    const text = "MiniMax is busy. Try again in a few minutes. MiniMax says: “rate limit (1002)”";
    const pause = { ...paused("limit-reached").pause, text };
    const facts = { agent: "minimax", unproved: null, resetsAt: null, now: 0 } as const;
    expect(nextSentence(pause, facts)).toBe("Press Continue in a few minutes.");
  });

  it("shows what a command printed only where no step shows it", () => {
    expect(note("prepare-failed")).toContain("npm error code ERESOLVE");
    // The panel of the check shows it right above.
    expect(note("check-not-run")).not.toContain("npm: command not found");
  });

  it("shows no key that a command or an agent printed", () => {
    const { run, pause } = paused("prepare-failed");
    const key = `sk-ant-${"a1B2".repeat(12)}`;
    const page = renderToStaticMarkup(
      <HostContext value={fakeHost(() => undefined)}>
        <CallsContext value={callsOf("prepare-failed")}>
          <PauseFoot
            run={run}
            pause={{ ...pause, text: `It said ${key}`, output: `KEY=${key}` }}
            projectId="fernpost"
          />
        </CallsContext>
      </HostContext>,
    );
    expect(page).not.toContain(key);
  });

  it("offers no note where no agent is there to get it", () => {
    const { run, pause } = paused("failed");
    const check = run.workflow.steps.find(({ id }) => id === pause.stepId)!;
    const workflow = { ...run.workflow, steps: [{ ...check, after: [] }], loops: [] };
    const page = renderToStaticMarkup(
      <HostContext value={fakeHost(() => undefined)}>
        <CallsContext value={callsOf("failed")}>
          <PauseFoot run={{ ...run, workflow }} pause={pause} projectId="fernpost" />
        </CallsContext>
      </HostContext>,
    );
    expect(buttons(page)).toEqual(["Run again", ...rows]);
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
          <PauseFoot run={run} pause={pause} projectId="fernpost" />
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
