import { describe, expect, it } from "@effect/vitest";

import { works } from "../../examples/works.ts";
import {
  type CardModel,
  cardsOf,
  changesSentence,
  saysOnlyTheState,
  spokenLabel,
} from "./cards.ts";
import type { RunView } from "@combraton/drawing/views";

const cards = (name: string, change = (run: RunView) => run): readonly CardModel[] => {
  const work = works.get(name);
  if (!work?.workflow) throw new Error(`There is no example “${name}” with a drawing.`);
  const { workflow, values, problems, runs, startedFromChat } = work;
  const run = runs.at(-1);
  const shown = run ? change(run) : null;
  return cardsOf({ workflow, run: shown, values, problems, plainChat: null, startedFromChat });
};

const card = (name: string, stepId: string, change = (run: RunView) => run): CardModel => {
  const found = cards(name, change).find((one) => one.step.id === stepId);
  if (!found) throw new Error(`“${name}” has no step “${stepId}”.`);
  return found;
};

const loudest = (name: string) =>
  cards(name)
    .filter((one) => one.loud !== null)
    .map((one) => [one.step.id, one.loud]);

describe("which card stands out", () => {
  it("is the one that needs the person, or else what failed, or else what works", () => {
    expect(loudest("permission")).toEqual([["build", "needsYou"]]);
    expect(loudest("second-round")).toEqual([["tests", "failed"]]);
    expect(loudest("running")).toEqual([
      ["read", "working"],
      ["errors", "working"],
    ]);
  });

  it("is the step a paused run stands at, and the step a draft has to mend", () => {
    expect(loudest("stopped")).toEqual([["build", "needsYou"]]);
    // The step whose work the failed check looked at stands out with it.
    expect(loudest("failed")).toEqual([
      ["build", "failed"],
      ["tests", "failed"],
    ]);
    expect(loudest("cannot-run")).toEqual([["build", "needsYou"]]);
  });

  it("is none when nothing waits, fails or works", () => {
    expect(loudest("draft")).toEqual([]);
    expect(loudest("done")).toEqual([]);
  });
});

describe("what the card of a step that cannot run yet says", () => {
  it("is what the step lacks, or else that it needs a fix", () => {
    expect(card("edit-unsaid", "build").state).toEqual({
      word: "Does not say what to do",
      tone: "needsYou",
    });
    expect(card("edit-unsaid", "tests").state?.word).toBe("Has no command");
    expect(card("edit-wrong-order", "review").state?.word).toBe("Needs a fix");
  });
});

describe("what a card says", () => {
  it("is green only for a command that passed, never for a review that approved", () => {
    const green = cards("done").filter((one) => one.state?.tone === "proved");
    expect(green.map((one) => [one.step.id, one.state?.word])).toEqual([["tests", "Passed"]]);
    expect(card("done", "review").state).toEqual({ word: "Finished", tone: "quiet" });
  });

  it("shows the command before there is a result, and where a question leads", () => {
    expect(card("draft", "tests")).toMatchObject({ command: "npm test -- notify", line: "" });
    expect(card("draft", "window")).toMatchObject({
      state: { word: "Stops for you" },
      leads: "The work goes on with “6 hours” or “24 hours”. “Stop here” ends the work.",
    });
  });

  it("keeps the plan until the step starts, whatever line the server sends", () => {
    const waits = (run: RunView): RunView => ({
      ...run,
      steps: run.steps.map((one) =>
        one.state === "waiting" ? { ...one, line: "Waits for the review" } : one,
      ),
    });
    expect(card("running", "tests", waits)).toMatchObject({
      command: "npm test -- notify",
      line: "",
    });
    expect(card("running", "window", waits)).toMatchObject({
      line: "How long should we keep trying to send a pickup message?",
      leads: "The work goes on with “6 hours” or “24 hours”. “Stop here” ends the work.",
    });
  });

  it("shows the plan when the line only repeats that the step is working", () => {
    const saying = (line: string) => (run: RunView) => ({
      ...run,
      steps: run.steps.map((one) => (one.stepId === "read" ? { ...one, line } : one)),
    });
    const plan = card("draft", "read").line;
    for (const line of ["Working", "Working again", "Reading the work", "Reading the work again"]) {
      expect(card("running", "read", saying(line)).line).toBe(plan);
    }
    expect(card("running", "read", saying("Reading send.ts")).line).toBe("Reading send.ts");
  });

  it("says nobody will be asked once the run has ended", () => {
    const ended = (run: RunView): RunView => ({
      ...run,
      state: "ended",
      endedAt: "2026-12-24T10:20:00.000Z",
    });
    expect(card("running", "window", ended).state).toBeNull();
  });

  it("says to a screen reader who does what, its state and what comes before", () => {
    expect(spokenLabel(card("running", "read"), [])).toBe(
      "Read how sending works. Claude Code. Working. It only reads. Find every place a pickup message is sent. Note how failures are handled today. Change nothing",
    );
    expect(spokenLabel(card("draft", "tests"), ["Review the change"])).toBe(
      "Notification tests. Proof. Not started. Passes only if npm test -- notify does. After Review the change",
    );
  });

  it("reads no full stop after a name that ends its sentence itself", () => {
    const one = card("running", "read");
    const asked = { ...one, step: { ...one.step, name: "Is it read?" } };
    expect(spokenLabel(asked, [])).toBe(
      "Is it read? Claude Code. Working. It only reads. Find every place a pickup message is sent. Note how failures are handled today. Change nothing",
    );
  });

  it("announces only the cards whose state changed", () => {
    expect(changesSentence(cards("running"), cards("running"))).toBeNull();
    expect(changesSentence(cards("running"), cards("question"))).toContain(
      "How long to try: Needs you.",
    );
  });
});

describe("the one line that is seen on a card", () => {
  const seen = (name: string, stepId: string) => card(name, stepId).says;

  it("is the state in words until there is a result", () => {
    expect(seen("draft", "read")).toBe("Not started");
    expect(seen("draft", "window")).toBe("Stops for you");
    expect(seen("running", "read")).toBe("Reading send.ts");
    expect(seen("done", "read")).toBe(card("done", "read").line);
  });

  it("says for which steps a step waits once the run is under way", () => {
    expect(seen("running", "plan")).toBe(
      "Waits for “Read how sending works” and “Look at sending errors”",
    );
    expect(seen("running", "review")).toBe("Waits for “Build the retry queue”");
    const review = card("running", "review");
    expect(spokenLabel(review, ["Build the retry queue"])).not.toContain("After");
    // Of many steps the line says only how many, so the names are still told.
    const many = { ...review, says: "Waits for 3 steps" };
    expect(spokenLabel(many, ["A", "B", "C"])).toContain("After A and B and C");
  });

  it("says what an agent waits for", () => {
    expect(seen("permission", "build")).toBe("Asks to run a command");
    expect(seen("question", "window")).toBe("Asks you a question");
    expect(seen("agent-question", "plan")).toBe("Asks you something");
  });

  it("never leaves a state to the colour", () => {
    expect(seen("failed", "tests")).toMatch(/failed/i);
    expect(seen("done", "tests")).toMatch(/passed/i);
    expect(card("done", "read").during).toBe("Finished");
    for (const name of ["running", "second-round", "failed", "stopped", "two-paths", "done"]) {
      for (const one of cards(name)) {
        const words = `${one.during ?? ""} ${one.says}`.toLowerCase();
        const state = one.state?.word.toLowerCase() ?? "";
        // What an agent does now says itself that the step works.
        const tells = one.requests.length > 0 || /^ (reading|searching|editing) /.test(words);
        expect(tells || words.includes(state)).toBe(true);
      }
    }
  });

  it("tells no time of a step that was cut off without an end", () => {
    const cut =
      (state: "stopped" | "working") =>
      (run: RunView): RunView => ({
        ...run,
        steps: run.steps.map((one) => ({ ...one, state, endedAt: null })),
      });
    expect(card("running", "read", cut("stopped")).times).toBeNull();
    expect(card("running", "read", cut("working")).times).not.toBeNull();
  });

  it("says a state once, also when the line of the server says it too", () => {
    const stopped = (run: RunView): RunView => ({
      ...run,
      steps: run.steps.map((one) =>
        one.stepId === "read" ? { ...one, state: "stopped", line: "Stopped." } : one,
      ),
    });
    expect(card("running", "read", stopped)).toMatchObject({ says: "Stopped.", during: null });
    // The panel has the word "Stopped" of its own, so it leaves this line out.
    const read = works.get("running")?.runs[0]?.steps.find(({ stepId }) => stepId === "read");
    if (!read) throw new Error("The example has no step “read”.");
    const view = { ...read, state: "stopped" as const };
    expect(saysOnlyTheState({ ...view, line: "Stopped." })).toBe(true);
    expect(saysOnlyTheState({ ...view, line: "Its files are kept." })).toBe(false);
  });

  it("says to the ear too that a step will never run", () => {
    const ended = (run: RunView): RunView => ({ ...run, endedAt: "2026-12-24T10:20:00.000Z" });
    expect(spokenLabel(card("running", "tests", ended), [])).toContain("Did not run");
  });
});

describe("a check without a command", () => {
  it("says so, and not half a sentence", () => {
    const one = card("draft", "tests");
    expect(spokenLabel({ ...one, command: " " }, [])).toContain("It has no command yet");
  });
});

describe("what a card says about a step that is not as it looks", () => {
  const change = (more: object) => (run: RunView) => ({
    ...run,
    steps: run.steps.map((one) => (one.stepId === "tests" ? { ...one, ...more } : one)),
  });

  it("never shows a result that was taken over as a green pass", () => {
    expect(card("done", "tests", change({ reused: true })).state).toEqual({
      word: "From the first path",
      tone: "quiet",
    });
  });

  it("shows and says the warning of a step", () => {
    const warning = "It may only read. What it changed was undone: a.ts and b.ts.";
    const warned = card("done", "tests", change({ warning }));
    expect(warned.warning).toBe(warning);
    expect(spokenLabel(warned, [])).toContain(warning.replace(/\.$/, ""));
  });
});

describe("a workflow that was made inside a chat", () => {
  const draft = works.get("draft");
  if (!draft?.workflow) throw new Error("There is no drawing to start from a chat.");
  const [read] = cardsOf({
    workflow: draft.workflow,
    run: null,
    values: {},
    problems: [],
    plainChat: null,
    startedFromChat: { chatId: "chat-1", stepId: "read" },
  });

  it("shows the chat as the first card, done, before anything has run", () => {
    expect(read?.step.id).toBe("read");
    expect(read?.state).toEqual({ word: "Done in your chat", tone: "quiet" });
  });
});

describe("an answer that came from the first path", () => {
  const second = (note: string) =>
    cards("two-paths", (run) => ({
      ...run,
      branchedFrom: run.branchedFrom && { ...run.branchedFrom, note },
    })).find((one) => one.step.id === "window");

  it("says where it was given, and that the note of this path is newer", () => {
    expect(second("Try for a week.")).toMatchObject({
      state: { word: "From the first path" },
      line: "On the first path: You chose 6 hours.",
      // Never cut on a card, as a result can be.
      warning: "Your note for this path came later and counts more.",
    });
    expect(second("")).toMatchObject({
      state: { word: "From the first path" },
      line: "You chose 6 hours.",
      warning: null,
    });
  });
});
