import { describe, expect, it } from "@effect/vitest";

import { works } from "../../examples/works.ts";
import { givenAnswers } from "./answered.tsx";
import { agentAnswers, meanwhileOf, shownAnswers } from "./shown-answers.ts";

const runOf = (name: string) => {
  const run = works.get(name)?.runs[0];
  if (!run) throw new Error(`There is no example "${name}".`);
  return run;
};
const main = (answers: ReturnType<typeof agentAnswers> | null) =>
  answers?.filter(({ isMain }) => isMain).map(({ words }) => words);

describe("the answers of an agent", () => {
  it("say which one is suggested, and that one stands out wherever it is", () => {
    const answers = agentAnswers([{ say: "24 hours" }, { say: "6 hours (Recommended)" }]);
    expect(answers.map(({ words, isSuggested }) => [words, isSuggested])).toEqual([
      ["24 hours", false],
      ["6 hours", true],
    ]);
    expect(main(answers)).toEqual(["6 hours"]);
  });

  it("have none stand out when the agent suggests none", () => {
    expect(main(agentAnswers([{ say: "24 hours" }, { say: "6 hours" }]))).toEqual([]);
  });

  it("show the signs that hide in them and in what is said about them", () => {
    const [one] = agentAnswers([{ say: "Yes\u202E", about: "It is\u200B safe.\nReally." }]);
    expect(one).toMatchObject({ words: "Yes<U+202E>", about: "It is<U+200B> safe.\nReally." });
  });

  it("are none for a question that only the chat can ask", () => {
    const [request] = runOf("agent-question").requests;
    expect(request?.kind === "agentQuestion" && shownAnswers(request)).toBeNull();
  });
});

describe("the answers of a drawing", () => {
  const [request] = runOf("question").requests;
  if (request?.kind !== "question") throw new Error("The drawing asks here.");

  it("have the first one stand out, and none is called suggested", () => {
    const answers = shownAnswers(request);
    expect(main(answers)).toEqual(["6 hours"]);
    expect(answers?.some(({ isSuggested }) => isSuggested)).toBe(false);
  });

  it("have none stand out when the first one ends the work", () => {
    const answers = shownAnswers({ ...request, answers: request.answers.toReversed() });
    expect(answers?.[0]).toMatchObject({ words: "Stop here", endsWork: true });
    expect(main(answers)).toEqual([]);
  });
});

describe("what happens while nobody answers", () => {
  const run = runOf("agent-offers");
  const asks = { kind: "agentQuestion", stepId: "plan" } as const;

  it("is that the step waits, and whether another one works", () => {
    expect(meanwhileOf(run, asks)).toEqual({
      why: null,
      wait: "This step waits, and no other step is working.",
    });
    const steps = run.steps.map((one) =>
      one.stepId === "errors" ? { ...one, state: "working" as const } : one,
    );
    expect(meanwhileOf({ ...run, steps }, asks).wait).toBe(
      "This step waits. Other steps go on working.",
    );
  });

  it("is that nothing after a question of the drawing starts, if something is after it", () => {
    const drawn = { kind: "question", stepId: "window" } as const;
    expect(meanwhileOf(run, drawn)).toEqual({
      why: "The workflow asks you here.",
      wait: "The steps after this one do not start until you answer.",
    });
    expect(meanwhileOf(run, { ...drawn, stepId: "tests" }).wait).toBe(
      "The run does not end until you answer.",
    );
  });
});

describe("what the person has answered", () => {
  it("is what agents asked and what the drawing asked, in the order of the steps", () => {
    const { answered = [] } = runOf("agent-offers");
    const done = runOf("running");
    const steps = runOf("second-round").steps;
    const given = givenAnswers({ runs: [{ ...done, steps, answered }] });
    expect(given.map(({ asked, about, answer }) => [asked, about, answer])).toEqual([
      ["Codex wants to run a command.", "grep -c timeout logs/december.log", "Allowed once"],
      ["How long should we keep trying to send a pickup message?", null, "You chose 6 hours."],
    ]);
  });

  it("is nothing that was taken over from the first path", () => {
    const run = runOf("second-round");
    const steps = run.steps.map((one) => ({ ...one, reused: true }));
    expect(givenAnswers({ runs: [{ ...run, steps }] })).toEqual([]);
  });
});
