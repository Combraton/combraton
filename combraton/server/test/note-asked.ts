// What agents were asked in a test, and which answer each of them gives.
import type { StartStep } from "@combraton/runner";
import type { FakeAgent } from "@combraton/runner/testing";

import type { TestAgents, TestPlace } from "./testkit.ts";

/**
 * Notes each step at its start, before the chat is known. The agent itself begins a moment later, and
 * still gives the answer that stood there at the start, also when the test has set another one since.
 */
export const makeAsked = (agents: TestAgents) => {
  const answers = new Map<StartStep, FakeAgent>();
  const agent: FakeAgent = (step, chat) => (answers.get(step) ?? agents.answer)(step, chat);
  const noteIn = (steps: TestPlace["steps"]) => {
    const { startStep } = steps;
    Object.assign(steps, {
      startStep: (step: StartStep) => {
        agents.asked.push(step);
        answers.set(step, agents.answer);
        return startStep(step);
      },
    });
  };
  return { agent, noteIn };
};
