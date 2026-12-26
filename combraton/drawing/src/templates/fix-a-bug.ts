import type { Template } from "../workflow.ts";

/**
 * A test shows the fault first. The same command then proves that it is gone. It runs once before all
 * that, because a command that does not work at all would look like a test that fails.
 */
export const fixABug: Template = {
  templateId: "fix-a-bug",
  from: "builtIn",
  workflow: {
    format: "combraton.workflow/1",
    name: "Fix a bug",
    summary:
      "Your test command runs first. Claude Code writes a test that fails because of the bug, then fixes the cause. The same command proves both, Codex reviews the fix, and you decide.",
    useWhen: "Something goes wrong, and you want proof that it is really fixed.",
    blanks: [
      {
        id: "what_goes_wrong",
        ask: "What goes wrong, and what should happen instead?",
        example: "The total is 0 when the cart has one item. It should be the price of the item.",
      },
      {
        id: "test_command",
        ask: "Which command runs your tests? They should all pass today.",
        example: "npm test",
      },
    ],
    steps: [
      {
        id: "before",
        kind: "check",
        name: "Try your test command",
        command: "{{test_command}}",
        after: [],
      },
      {
        id: "show",
        kind: "agent",
        name: "Show the bug",
        agent: "claude",
        files: "changes",
        brief:
          "This goes wrong: {{what_goes_wrong}}\n\nFind the cause in the code. Then write one test that fails today because of it, and that will pass once it is fixed. The command `{{test_command}}` must run this test. Do not fix the bug yet and do not change other tests. Say where the cause is and why you are sure.",
        gives: "a failing test",
        after: ["before"],
      },
      {
        id: "fails",
        kind: "check",
        name: "See the test fail",
        command: "! ({{test_command}}\n)",
        after: ["show"],
      },
      {
        id: "fix",
        kind: "agent",
        name: "Fix the cause",
        agent: "claude",
        files: "changes",
        brief:
          "This goes wrong: {{what_goes_wrong}}\n\nA new test shows it. Fix the cause and not only what the test sees, with the smallest change that does it. Do not weaken or remove a test. If the tests or the review send the work back, mend what they name.",
        gives: "the fix",
        after: ["fails"],
      },
      {
        id: "passes",
        kind: "check",
        name: "See the test pass",
        command: "{{test_command}}",
        after: ["fix"],
      },
      {
        id: "review",
        kind: "review",
        name: "Review the fix",
        agent: "codex",
        files: "reads",
        brief:
          "This went wrong: {{what_goes_wrong}}\n\nRead the new test and the fix. Does the test really show this bug? Does the fix remove the cause, also in other places with the same mistake? Can it break something else? Send it back only for real problems, and say for each one where it is and what must be different.",
        gives: "reviewed fix",
        after: ["passes"],
      },
      {
        id: "decide",
        kind: "question",
        name: "Decide what happens",
        question: "Do you want to keep this fix?",
        answers: [
          { say: "Keep it", then: "continue" },
          { say: "Stop here", then: "end" },
        ],
        after: ["review"],
      },
    ],
    loops: [
      { from: "fails", backTo: "show", max: 2 },
      { from: "passes", backTo: "fix", max: 3 },
      { from: "review", backTo: "fix", max: 2 },
    ],
  },
};
