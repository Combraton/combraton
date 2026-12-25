import type { Template } from "../workflow.ts";

/** Read, plan, ask the person, build, prove and review: for work that needs a thought before it. */
export const buildAFeature: Template = {
  templateId: "build-a-feature",
  from: "builtIn",
  workflow: {
    format: "combraton.workflow/1",
    name: "Build a feature",
    summary:
      "Codex reads how your project works, and Claude Code writes a plan. You agree to it. Then Claude Code builds it, your tests prove it, Codex reviews it, and you decide whether to keep it.",
    useWhen:
      "You want something new that touches several places, and you want to see the plan first.",
    blanks: [
      {
        id: "feature",
        ask: "What should people be able to do afterwards?",
        example: "Download their invoices as one file",
      },
      {
        id: "test_command",
        ask: "Which command runs your tests?",
        example: "npm test",
      },
    ],
    steps: [
      {
        id: "read",
        kind: "agent",
        name: "Learn how it works",
        agent: "codex",
        files: "reads",
        brief:
          "Somebody will build this next: {{feature}}\n\nRead the project and find out what it touches. Say which files matter and what each one does, how the project does similar things today, which tests cover this part, and what could easily break. Give facts with their place in the code, and no plan.",
        gives: "how it works today",
        after: [],
      },
      {
        id: "plan",
        kind: "agent",
        name: "Plan the work",
        agent: "claude",
        files: "reads",
        brief:
          "This is wanted: {{feature}}\n\nWrite a short plan from what the step before you found out. Say in plain words what will be different for the people who use it, which files change, which tests show that it works, and what you leave out on purpose. Name every open choice and say what you would pick. A person reads this plan and decides, so keep it under one page.",
        gives: "the plan",
        after: ["read"],
      },
      {
        id: "agree",
        kind: "question",
        name: "Agree to the plan",
        question: "Is this what you want to have built?",
        answers: [
          { say: "Yes, build it", then: "continue" },
          { say: "Stop here", then: "end" },
        ],
        after: ["plan"],
      },
      {
        id: "build",
        kind: "agent",
        name: "Build the feature",
        agent: "claude",
        files: "changes",
        brief:
          "Build this: {{feature}}\n\nFollow the plan that the person agreed to. Write a test for each thing that people can do afterwards. Do it the way the project does similar things, and change nothing that the plan does not need. If a test or the review sends the work back, mend what it names.",
        gives: "the feature",
        after: ["agree"],
      },
      {
        id: "tests",
        kind: "check",
        name: "Run the tests",
        command: "{{test_command}}",
        after: ["build"],
      },
      {
        id: "review",
        kind: "review",
        name: "Review the feature",
        agent: "codex",
        files: "reads",
        brief:
          "This was wanted: {{feature}}\n\nCompare the change with the plan. Look for mistakes, cases that nobody thought of, things without a test, and changes that nobody asked for. Send it back only for real problems, and say for each one where it is and what must be different.",
        gives: "reviewed feature",
        after: ["tests"],
      },
      {
        id: "decide",
        kind: "question",
        name: "Decide what happens",
        question: "Do you want to keep this feature?",
        answers: [
          { say: "Keep it", then: "continue" },
          { say: "Stop here", then: "end" },
        ],
        after: ["review"],
      },
    ],
    loops: [
      { from: "tests", backTo: "build", max: 3 },
      { from: "review", backTo: "build", max: 2 },
    ],
  },
};
