import { describe, expect, it } from "@effect/vitest";
import { RuntimeRequestId } from "@combraton-base/contracts";

import { keepCommand, mayAlsoOf, promptOf, wholeCommandOf, withMayAlso } from "./wholeCommands.ts";

const command = "/bin/zsh -lc 'npm run db:migrate'";
const cwd = "/a project é/runs/run-1";
const shown = `${command}\ncwd ${cwd}`;
/** With all the fields that Codex sent when it was recorded. */
const real = {
  kind: "command",
  threadId: "thread-1",
  turnId: "turn-1",
  itemId: "exec-1",
  startedAtMs: 1,
  environmentId: "local",
  reason: "May I change the database?",
  command,
  cwd,
  commandActions: [{ type: "unknown", command: "npm run db:migrate" }],
  proposedExecpolicyAmendment: ["/bin/zsh", "-lc", "npm run db:migrate"],
  availableDecisions: ["accept", "cancel"],
};

let count = 0;
const keep = (asked: unknown) => {
  const requestId = RuntimeRequestId.make(`request-${(count += 1)}`);
  keepCommand(requestId, asked);
  return requestId;
};

describe("a command that Codex asks about", () => {
  it("is known as a whole, with its folder", () => {
    expect(wholeCommandOf(keep(real), shown)).toEqual({ command, folder: cwd, hasReason: true });
    const none = { additionalPermissions: null, approvalId: null, networkApprovalContext: null };
    expect(wholeCommandOf(keep({ ...real, ...none }), shown)).toBeDefined();
    const older = keep({ command, cwd });
    expect(wholeCommandOf(older, shown)).toEqual({ command, folder: cwd, hasReason: false });
  });

  it("is known in the shape that a real Codex sent, whatever reason it gave", () => {
    const touch = `/bin/zsh -lc "touch '${cwd}/one.txt'"`;
    const asked = (reason: string | null) =>
      keep({
        ...real,
        reason,
        command: touch,
        commandActions: [{ type: "unknown", command: `touch '${cwd}/one.txt'` }],
        proposedExecpolicyAmendment: ["touch", `${cwd}/one.txt`],
        availableDecisions: [
          "accept",
          { acceptWithExecpolicyAmendment: { execpolicy_amendment: ["touch"] } },
          "cancel",
        ],
      });
    const found = (id: string) => wholeCommandOf(id, `${touch}\ncwd ${cwd}`);
    const whole = { command: touch, folder: cwd, hasReason: true };
    expect(found(asked("The first exact command?"))).toEqual(whole);
    expect(found(asked("The second exact command?"))).toEqual(whole);
    for (const none of [null, "", " \n"]) {
      expect(found(asked(none))).toEqual({ ...whole, hasReason: false });
    }
  });

  it.each([
    ["was cut", shown.slice(0, -3)],
    ["has only the command", command],
    ["has a line more", `${shown}\nnetwork https example.com`],
    ["has other white space", shown.replace(" -lc", "  -lc")],
    ["is missing", ""],
  ])("is not, when the text for the person %s", (_, text) => {
    expect(wholeCommandOf(keep(real), text)).toBeUndefined();
  });

  it.each([
    ["it is input for a program at work", { kind: "writeStdin" }],
    ["it is only a part of a command", { approvalId: "part-1" }],
    ["it would run on another computer", { environmentId: "cloud" }],
    [
      "it is about the network",
      { networkApprovalContext: { host: "example.com", protocol: "https" } },
    ],
    ["it wants more files", { additionalPermissions: { fileSystem: { write: ["/"] } } }],
    ["it wants the network", { additionalPermissions: { network: { enabled: true } } }],
    ["it wants more, but does not say what", { additionalPermissions: {} }],
    [
      "it offers a rule for the network",
      { proposedNetworkPolicyAmendments: [{ host: "example.com", action: "allow" }] },
    ],
    ["it has a field that nobody here knows", { sandbox: "none" }],
    ["there is no command", { command: null }],
    ["the reason is no text", { reason: { text: "Look" } }],
    ["the command is blank", { command: " \n" }],
    ["there is no folder", { cwd: null }],
    ["the folder is blank", { cwd: "" }],
    ["a sign in the command cannot be seen", { command: `${command}\u200b` }],
    ["the command goes back to the start of its line", { command: `rm -rf .\r${command}` }],
    ["the text runs from right to left", { command: `\u202e${command}` }],
    ["a sign in the folder cannot be seen", { cwd: `${cwd}\u2060` }],
  ])("is not, when %s", (_, change) => {
    const asked = { ...real, ...change };
    expect(wholeCommandOf(keep(asked), `${asked.command}\ncwd ${asked.cwd}`)).toBeUndefined();
  });

  it.each([[undefined], [null], ["ls"], [[command, cwd]]])(
    "is not, when all it sent is %j",
    (sent) => {
      expect(wholeCommandOf(keep(sent), shown)).toBeUndefined();
    },
  );

  it("cannot pretend to be another command in another folder", () => {
    // Both show the same text, but the second one runs something else somewhere else.
    const one = keep({ ...real, command: "ls\ncwd /a", cwd: "/b" });
    const other = keep({ ...real, command: "ls", cwd: "/a\ncwd /b" });
    const text = "ls\ncwd /a\ncwd /b";
    expect(wholeCommandOf(one, text)).toEqual({
      command: "ls\ncwd /a",
      folder: "/b",
      hasReason: true,
    });
    expect(wholeCommandOf(other, text)).toEqual({
      command: "ls",
      folder: "/a\ncwd /b",
      hasReason: true,
    });
  });

  it("is not known for a request of before a restart, or of another agent", () => {
    expect(wholeCommandOf("another request", shown)).toBeUndefined();
  });

  it("does not stay when the same request comes again and asks for more", () => {
    const requestId = keep(real);
    keepCommand(requestId, { ...real, additionalPermissions: { network: {} } });
    expect(wholeCommandOf(requestId, shown)).toBeUndefined();
    expect(mayAlsoOf(requestId)).toHaveLength(1);
    keepCommand(requestId, real);
    expect(mayAlsoOf(requestId)).toEqual([]);
  });

  it("says in the chat what it wants more, and our own panel gets the text without that", () => {
    const more = { ...real, additionalPermissions: { fileSystem: { write: ["/out\n"] } } };
    const inChat = withMayAlso(shown, more);
    const words = "If you allow this, the agent may also:\n- change /out<U+000A>";
    expect(inChat).toBe(`${shown}\n\n${words}`);
    expect(promptOf(keep(more), inChat ?? "")).toBe(shown);
    expect(withMayAlso(undefined, more)).toBe(words);
    expect(promptOf(keep(more), words)).toBe("");
    // After a restart nothing is known of it, and then the text still says it.
    expect(promptOf("another request", inChat ?? "")).toBe(inChat);
    expect(withMayAlso(shown, real)).toBe(shown);
    expect(withMayAlso(undefined, real)).toBeNull();
  });

  it("is forgotten when many came after it", () => {
    const first = keep(real);
    const last = Array.from({ length: 500 }, () => keep(real)).at(-1) ?? "";
    expect(wholeCommandOf(first, shown)).toBeUndefined();
    expect(wholeCommandOf(last, shown)).toBeDefined();
  });
});
