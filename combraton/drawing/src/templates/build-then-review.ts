import type { Template } from "../workflow.ts";

/** One agent builds, another one reviews, a command proves it, and the person decides. */
export const buildThenReview: Template = {
  templateId: "build-then-review",
  from: "builtIn",
  workflow: {
    format: "combraton.workflow/1",
    name: "Build, then review",
    summary:
      "Claude Code builds what you ask for. Codex reviews it and can send it back. Your command proves that it works, then you decide whether to keep it.",
    useWhen: "You know what you want to have built, and a command can show that it works.",
    blanks: [
      {
        id: "what_to_build",
        ask: "What should be built?",
        example: "A page that lists all orders of today",
      },
      {
        id: "proof_command",
        ask: "Which command proves that it works?",
        example: "npm test",
      },
    ],
    steps: [
      {
        id: "build",
        kind: "agent",
        name: "Build it",
        agent: "claude",
        files: "changes",
        brief:
          "Build this: {{what_to_build}}\n\nRead how the project does similar things first, and do it the same way. Add or change tests for what you build. Change nothing that is not needed for it. If a review sends the work back, mend what it names.",
        gives: "the change",
        after: [],
      },
      {
        id: "review",
        kind: "review",
        name: "Review the change",
        agent: "codex",
        files: "reads",
        brief:
          "This was asked for: {{what_to_build}}\n\nRead the change and compare it with what was asked for. Look for mistakes, missing cases, missing tests and changes that nobody asked for. Send it back only for real problems, and say for each one where it is and what must be different.",
        gives: "reviewed change",
        after: ["build"],
      },
      {
        id: "proof",
        kind: "check",
        name: "Prove that it works",
        command: "{{proof_command}}",
        after: ["review"],
      },
      {
        id: "decide",
        kind: "question",
        name: "Decide what happens",
        question: "Do you want to keep this work?",
        answers: [
          { say: "Keep it", then: "continue" },
          { say: "Stop here", then: "end" },
        ],
        after: ["proof"],
      },
    ],
    loops: [{ from: "review", backTo: "build", max: 3 }],
  },
};
