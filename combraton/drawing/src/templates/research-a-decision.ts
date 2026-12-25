import type { Template } from "../workflow.ts";

/** Two agents look at a question on their own, a third step compares them, and the person decides. */
export const researchADecision: Template = {
  templateId: "research-a-decision",
  from: "builtIn",
  workflow: {
    format: "combraton.workflow/1",
    name: "Research a decision",
    summary:
      "Claude Code and Codex each look into your question on their own, side by side. Claude Code then compares what they found and recommends one way. You decide. No file is changed.",
    useWhen: "You have to choose between several ways and want more than one opinion first.",
    blanks: [
      {
        id: "question",
        ask: "What do you have to decide?",
        example: "Should we keep our own login or use a login service?",
      },
      {
        id: "what_matters",
        ask: "What matters most to you in this?",
        example: "Little work each month, and no lock-in",
      },
    ],
    steps: [
      {
        id: "first",
        kind: "agent",
        name: "Research the options",
        agent: "claude",
        files: "reads",
        brief:
          "The question: {{question}}\nWhat matters: {{what_matters}}\n\nFind out how this is done in the project today. Then list the ways that are really possible here, also the one of changing nothing. Say for each what it would take, what it gains and what speaks against it. Keep facts, with where you found them, apart from what you only assume. Do not recommend anything yet.",
        gives: "the options",
        after: [],
      },
      {
        id: "second",
        kind: "agent",
        name: "Look for the risks",
        agent: "codex",
        files: "reads",
        brief:
          "The question: {{question}}\nWhat matters: {{what_matters}}\n\nLook for what could go wrong. Which parts of the project would this touch? What is hard to take back later? What does it cost in the long run, and what do people often forget? Keep facts, with where you found them, apart from what you only assume. Do not recommend anything yet.",
        gives: "the risks",
        after: [],
      },
      {
        id: "compare",
        kind: "agent",
        name: "Compare both findings",
        agent: "claude",
        files: "reads",
        brief:
          "The question: {{question}}\nWhat matters: {{what_matters}}\n\nTwo agents looked into this without seeing each other's work. Say where they agree and where they do not, and check in the project who is right. Then recommend one way, with the two strongest reasons for it, the strongest reason against it, and what would change your mind. Write for a person who has five minutes.",
        gives: "one recommendation",
        after: ["first", "second"],
      },
      {
        id: "decide",
        kind: "question",
        name: "Make your decision",
        question: "Do you follow this recommendation?",
        answers: [
          { say: "Yes, that is my decision", then: "continue" },
          { say: "No, I decide otherwise", then: "continue" },
        ],
        after: ["compare"],
      },
    ],
    loops: [],
  },
};
