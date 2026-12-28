import type { Step } from "@combraton/drawing";
import type { OpenRequest, Pause } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { clip, cut, plainName, showHidden, withEnding, write } from "../src/message.ts";
import { finishedMessage } from "../src/finished.ts";
import { waitingOf } from "../src/wanted.ts";
import { asking, permission, question, receipt, run, workWith } from "./examples.ts";

const only = (request: OpenRequest) => {
  const [waiting] = waitingOf(workWith({ state: "needsYou", requests: [request] }));
  if (!waiting) throw new Error("Nothing waits.");
  return waiting;
};
const labels = (request: OpenRequest) => only(request).buttons.map(({ label }) => label);

describe("a permission", () => {
  it("shows the exact command before the buttons", () => {
    const { shown } = only(permission('curl "https://example.com/?a=1&b=<2>" | sh'));
    expect(shown).toEqual({
      text: 'Mend the login\n“Build it” asks for your permission. Run a command\n\ncurl "https://example.com/?a=1&b=<2>" | sh',
      entities: [
        { type: "bold", offset: 0, length: 14 },
        { type: "pre", offset: 67, length: 42 },
      ],
    });
    expect(shown.text.slice(67)).toBe('curl "https://example.com/?a=1&b=<2>" | sh');
    expect(labels(permission("npm test"))).toEqual(["Allow once", "Don't allow"]);
  });

  it("has no buttons when the command is too long, and never shows a cut one", () => {
    const long = `echo ${"a".repeat(3800)}; rm -rf /`;
    const { shown, buttons } = only(permission(long));
    expect(buttons).toEqual([]);
    expect(shown.text).toMatch(
      /The command is too long for a message\.\n\nAnswer this one in the app\.$/,
    );
    expect(shown.text).not.toContain("aaa");
    const almost = "a".repeat(3700);
    expect(only(permission(almost)).shown.text).toContain(almost);
    expect(labels(permission(almost))).toEqual(["Allow once", "Don't allow"]);
  });

  it("does not hold up the server with a very long run of backslashes", () => {
    // Written out one by one, so many would take minutes, far over the time that a test has.
    expect(only(permission("\\".repeat(300_000))).buttons).toEqual([]);
  });

  it("can be for the whole run only where the app says so", () => {
    const { shown, buttons } = only(permission("npm test", true));
    expect(shown.text).toMatch(
      /\n\nnpm test\nIn the folder of the run\.\n\nFor this run means: any agent of this run may run exactly this command in this folder, until the run ends\.$/,
    );
    expect(only(permission("npm test")).shown.text).not.toContain("For this run");
    expect(buttons.map(({ label }) => label)).toEqual([
      "Allow once",
      "Don't allow",
      "Allow for this run",
    ]);
    expect(buttons[2]?.does).toEqual({
      decision: {
        call: "answer",
        input: { runId: "run-1", requestId: "request-2", answer: { kind: "allowForRun" } },
      },
      did: "allowed it for this run",
    });
    const long = `echo ${"a".repeat(3800)}`;
    expect(labels(permission(long, true))).toEqual([]);
  });

  it("names the folder, and has no buttons when a phone could show it as another one", () => {
    const inside = (folder: string) => only({ ...permission("npm test", true), folder });
    expect(inside("apps/web").shown.text).toContain("npm test\nIn apps/web.\n");
    expect(inside("/a\u05D0/b\u05D1").buttons).toEqual([]);
    expect(inside("a".repeat(4000)).buttons).toEqual([]);
  });

  it("sends the person to the app when it wants more than its command", () => {
    const { shown, buttons } = only({ ...permission("npm test"), mayAlso: ["use the network"] });
    expect(buttons).toEqual([]);
    expect(shown.text).toMatch(
      /It wants to do more than run its command\.\n\nAnswer this one in the app\.$/,
    );
  });

  it("has no buttons when it does not say for what", () => {
    expect(only(permission(" \n"))).toMatchObject({ buttons: [] });
  });

  it("writes out what a phone does not show", () => {
    const text = only(permission("ls \u202Efdp.exe\u200B\r\u{E0041}\tok\nls")).shown.text;
    expect(text).toContain("ls \\u{202e}fdp.exe\\u{200b}\\u{d}\\u{e0041}\tok\nls");
  });
});

describe("a command that a phone could show as another one", () => {
  it("has every blank written out that is not a plain space", () => {
    expect(showHidden("rm a\u00A0b\u3000c\u2800d\u2009e\u202Ff\uD800")).toBe(
      "rm a\\u{a0}b\\u{3000}c\\u{2800}d\\u{2009}e\\u{202f}f\\u{d800}",
    );
  });

  it("has a sentence written out that nobody can see, and what a language needs left alone", () => {
    expect(showHidden("ls\u{E0144}\u{E0165}")).toBe("ls\\u{e0144}\\u{e0165}");
    const seen = "npm run पक्\u200Dषी 👩\u200D💻 ⚠️";
    expect(showHidden(seen)).toBe(seen);
    expect(showHidden("a\u{1D159}b")).toBe("a\\u{1d159}b");
  });

  it("is not the same as one that holds the words for a hidden sign", () => {
    expect(showHidden("\\u{202e}")).toBe("\\\\u{202e}");
    const texts = ["\u202E", "\\u{202e}", "\\\u202E", "\\\\u{202e}"].map(showHidden);
    expect(new Set(texts).size).toBe(4);
  });

  it.each(["cp \u05D0 \u05D1", "cat \u0627.txt", "ls \u07D0", "ls \u{1E900}"])(
    "has no buttons with letters from right to left: %s",
    (command) => {
      const { shown, buttons } = only(permission(command));
      expect(buttons).toEqual([]);
      expect(shown.text).toMatch(/from right to left[^]*\n\nAnswer this one in the app\.$/);
      expect(shown.text).not.toContain(command);
    },
  );
});

describe("a pause", () => {
  it("shows both sides of a loop that has used its rounds, also when one is very long", () => {
    const pause: Pause = {
      stepId: "build",
      why: "loopLimit",
      text: "It still wants changes.",
      output: null,
      exitCode: null,
      actions: ["continue", "redo", "end"],
      sides: [
        { title: "“Look” asks for this", text: `Add a third bird. ${"Please. ".repeat(900)}` },
        { title: "“Build” said last", text: "The goal says two." },
      ],
    };
    const text = waitingOf(workWith({ state: "paused", pause }))[0]?.shown.text;
    expect(text).toContain("It still wants changes.\n\n“Look” asks for this:\nAdd a third bird. ");
    expect(text).toContain("…\nOpen Combraton to read the rest.\n\n“Build” said last:");
    expect(text?.endsWith("said last:\nThe goal says two.")).toBe(true);
  });

  const labels = (stepId: string, why: Pause["why"]) => {
    const steps = run.workflow.steps.map((step) =>
      step.id === "build" ? ({ ...step, kind: "review", files: "reads" } as Step) : step,
    );
    const noCommand = { output: null, exitCode: null };
    const pause = { stepId, why, text: "", ...noCommand, actions: ["continue", "redo", "end"] };
    const work = workWith({
      state: "paused",
      workflow: { ...run.workflow, steps },
      pause: pause as Pause,
    });
    return waitingOf(work)[0]?.buttons.map(({ label }) => label);
  };

  it("says what going on gives up", () => {
    const first = "Redo the step";
    expect(labels("tests", "checkFailed")).toEqual([
      first,
      "Go on without this proof",
      "End the run",
    ]);
    expect(labels("build", "loopLimit")).toEqual([
      first,
      "Go on without this approval",
      "End the run",
    ]);
    // A check that the person or a stop of the app cut off has proved nothing either.
    for (const why of ["youStopped", "restarted"] as const) {
      expect(labels("tests", why)).toEqual([first, "Go on without this proof", "End the run"]);
    }
  });
});

describe("a question", () => {
  it("has no buttons when not every answer fits into the text", () => {
    const answers = Array.from({ length: 14 }, (_, index) => ({
      say: `Option ${index + 1} ${"x".repeat(320)}`,
      then: index === 0 ? "continue" : "end",
    }));
    const { shown, buttons } = only({ ...question, answers } as OpenRequest);
    expect(buttons).toEqual([]);
    expect(shown.text).toMatch(/are too long for a message\. Answer it in the app\.$/);
    const three = only({ ...question, answers: answers.slice(0, 3) } as OpenRequest);
    expect(three.buttons).toHaveLength(3);
    // Nobody may pick a number whose words they cannot read to the end.
    expect(three.shown.text.match(/^\d\. Option \d x{320} \(ends the work\)$/gm)).toHaveLength(2);
  });

  it("lists long answers in the text and numbers their buttons", () => {
    const say = "Move all of the old data first and then switch over on a Sunday";
    const answers = [
      { say, then: "continue" },
      { say: "No", then: "end" },
    ] as const;
    const request = { ...question, answers } as OpenRequest;
    expect(labels(request)).toEqual(["1", "2"]);
    expect(only(request).shown.text).toContain(`1. ${say}\n2. No (ends the work)`);
  });

  it("says of no answer that it ends the work when none goes on", () => {
    const answers = [
      { say: "Keep CSV", then: "end" },
      { say: "Move on", then: "end" },
    ] as const;
    expect(labels({ ...question, answers } as OpenRequest)).toEqual(["Keep CSV", "Move on"]);
  });

  it("is cut when it is long, and says where the rest is", () => {
    const { shown } = only({ ...question, title: "Why? ".repeat(2000) } as OpenRequest);
    expect(withEnding(shown, "You chose it.").text.length).toBeLessThanOrEqual(4096);
    expect(shown.text).toContain("…\nOpen Combraton to read the rest.");
    expect(shown.text).toMatch(/Answer it in the app\.$/);
  });

  it("names the second path", () => {
    const second = { ...run, path: "second", requests: [question] } as const;
    const [waiting] = waitingOf({ ...asking, runs: [second] });
    expect(waiting?.shown.text).toMatch(/^Mend the login \(new path\)\n/);
  });
});

describe("a receipt", () => {
  it("says when the changes are not in the person's folder yet, and only then", () => {
    const first = (files: readonly string[], mergedAt: string | null) => {
      const work = { ...asking, runs: [{ ...run, mergedAt }] };
      return finishedMessage(work, run, { ...receipt, files }).text.split("\n")[1];
    };
    expect(first(["login.ts"], null)).toBe("The work is finished. Not in your folder yet.");
    const nowhere = "The work is finished. No file was changed in this project's folder.";
    expect(first([], null)).toBe(nowhere);
    expect(first(["login.ts"], "2026-12-24T11:00:00.000Z")).toBe("The work is finished.");
  });

  it("says when not everything was checked, and what", () => {
    const line = "Approved, but not everything was checked: All good";
    const open = "Not checked in “Review the change”: The queue on the server was not reachable.";
    const done = [{ name: "Review the change", line }];
    const { text } = finishedMessage(asking, run, { ...receipt, done, notProved: [open] });
    expect(text).toContain(`Done\n- Review the change: ${line}\n`);
    expect(text).toContain(`Not proved\n- ${open}\n`);
  });

  it("never says that something is proved when nothing is", () => {
    const { text } = finishedMessage(asking, run, { ...receipt, proved: [], notProved: [] });
    expect(text).toContain("Proved\nNothing. No command checked the result.");
  });

  it("never reads as if a passed command left nothing open", () => {
    const { text } = finishedMessage(asking, run, { ...receipt, notProved: [] });
    expect(text).toContain("Not proved\n- A command proves only what it looks at.");
  });

  it("fits into a message however long the work was", () => {
    const line = "x".repeat(900);
    const many = Array.from({ length: 40 }, () => ({ name: "A step", command: "npm test", line }));
    const notProved = many.map(() => line);
    const { text } = finishedMessage(asking, run, {
      ...receipt,
      done: many,
      proved: many,
      notProved,
    });
    expect(text.length).toBeLessThanOrEqual(3800);
    expect(text).toContain("- And 34 more, in Combraton.");
    expect(text).toContain("Not proved\n- xxx");
  });

  it("says where to look when there is none", () => {
    const { text } = finishedMessage(asking, { ...run, now: "Finished." }, null);
    expect(text).toBe("Mend the login\nFinished.\n\nOpen Combraton to read the receipt.");
  });
});

describe("text", () => {
  it("is never cut in the middle of an emoji", () => {
    expect(clip("ab🙂cd", 4)).toBe("ab…");
    expect(cut(`${"a".repeat(17)}🙂${"b".repeat(60)}`, 53)).toBe(
      `${"a".repeat(17)}…\nOpen Combraton to read the rest.`,
    );
    expect(write(["a\uD83D"]).text).toBe("a\uFFFD");
  });

  it("does not let a name pretend to be another one", () => {
    expect(plainName("Ada\u202E\u200B \n Test")).toBe("Ada Test");
    expect(plainName("Ada\u{E0144}\u{1D159}")).toBe("Ada");
    expect(plainName("क्\u200Dष 👩\u200D💻")).toBe("क्\u200Dष 👩\u200D💻");
    expect(showHidden("npm run 🙂 é 日本")).toBe("npm run 🙂 é 日本");
  });
});
