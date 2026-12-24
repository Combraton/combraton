import type { OpenRequest } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { clip, cut, plainName, showHidden, withEnding, write } from "../src/message.ts";
import { finishedMessage, waitingOf } from "../src/wanted.ts";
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
      text: 'Mend the login\n"Build it" asks for your permission. Run a command\n\ncurl "https://example.com/?a=1&b=<2>" | sh',
      entities: [
        { type: "bold", offset: 0, length: 14 },
        { type: "pre", offset: 67, length: 42 },
      ],
    });
    expect(shown.text.slice(67)).toBe('curl "https://example.com/?a=1&b=<2>" | sh');
    expect(labels(permission("npm test"))).toEqual(["Allow", "Refuse"]);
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
    expect(labels(permission(almost))).toEqual(["Allow", "Refuse"]);
  });

  it("has no buttons when it does not say for what", () => {
    expect(only(permission(" \n"))).toMatchObject({ buttons: [] });
  });

  it("writes out what a phone does not show", () => {
    const text = only(permission("ls \u202Efdp.exe\u200B\r\u{E0041}\tok\nls")).shown.text;
    expect(text).toContain("ls \\u{202e}fdp.exe\\u{200b}\\u{d}\\u{e0041}\tok\nls");
  });
});

describe("a question", () => {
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

  it("is cut when it is long, and says where the rest is", () => {
    const { shown } = only({ ...question, title: "Why? ".repeat(2000) } as OpenRequest);
    expect(withEnding(shown, "You chose it.").text.length).toBeLessThanOrEqual(4096);
    expect(shown.text).toContain("…\nOpen Combraton to read the rest.");
    expect(shown.text).toMatch(/as a note\.$/);
  });

  it("of an agent has no buttons, because it is answered in its chat", () => {
    const waiting = only({
      kind: "agentQuestion",
      requestId: "request-3",
      stepId: "build",
      chatId: "chat-1",
      title: "Which database do you use?",
    });
    expect(waiting.shown.text).toBe(
      'Mend the login\n"Build it" asks you: Which database do you use?\n\nAnswer it in its chat in Combraton.',
    );
    expect(waiting.buttons).toEqual([]);
  });

  it("names the second path", () => {
    const second = { ...run, path: "second", requests: [question] } as const;
    const [waiting] = waitingOf({ ...asking, runs: [second] });
    expect(waiting?.shown.text).toMatch(/^Mend the login \(second path\)\n/);
  });
});

describe("a receipt", () => {
  it("never says that something is proved when nothing is", () => {
    const { text } = finishedMessage(asking, run, { ...receipt, proved: [], notProved: [] });
    expect(text).toContain("Proved\nNothing. No command checked the result.");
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
    expect(showHidden("npm run 🙂 é 日本")).toBe("npm run 🙂 é 日本");
  });
});
