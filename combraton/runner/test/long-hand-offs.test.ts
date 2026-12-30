// How much the steps before a step hand on to it, when there are many and each says a lot.
import { expect, it } from "vite-plus/test";

import { writeBrief } from "../src/brief.ts";
import { givenParts } from "../src/given.ts";
import { handOffs } from "../src/hand-offs.ts";
import { readHistory } from "../src/history.ts";
import { nothingToTell, type RunEvent, type RunInput } from "../src/index.ts";
import { agent, check, checked, did, numbered, reader, runOf } from "./drawings.ts";

const long = "w".repeat(10_000);
const whole = `Did it\n${"w".repeat(3993)}\n[cut here]`;

/** Steps one after the other. Each of them ended with a very long text. */
const chainOf = (count: number) => {
  const steps = Array.from({ length: count }, (_, at) =>
    agent(`s${at + 1}`, at === 0 ? [] : [`s${at}`]),
  );
  const events = steps.flatMap(({ id }) => did(id, 1, { result: "Did it", said: long }));
  return { steps, events };
};
const idsOf = (steps: readonly { readonly id: string }[]) => steps.map(({ id }) => id);
const textsFor = (input: RunInput, events: readonly RunEvent[], stepId: string) => {
  const step = input.workflow.steps.find(({ id }) => id === stepId);
  if (step?.kind !== "agent") throw new Error(`There is no agent "${stepId}".`);
  const history = readHistory(input, numbered(events));
  const about = { input, step, history, memory: { ...nothingToTell, others: "m".repeat(9000) } };
  return {
    handed: handOffs(input, step, history),
    given: givenParts(input, step, history),
    brief: writeBrief({ ...about, mark: "k3x9", personsFiles: [] }),
  };
};

it("a run with 12 steps gets the same words as ever: each text up to its own limit", () => {
  const { steps, events } = chainOf(12);
  const { handed } = textsFor(runOf(steps), events, "s12");
  expect(handed.map(({ step, theirs }) => [step.id, theirs])).toEqual(
    steps.slice(0, 11).map(({ id }) => [id, whole]),
  );
});

it("a run with 20 steps keeps all words, as long as they are not too many together", () => {
  const { steps } = chainOf(20);
  const said = "w".repeat(2500);
  const events = steps.flatMap(({ id }) => did(id, 1, { result: "Did it", said }));
  const { handed } = textsFor(runOf(steps), events, "s20");
  expect(handed).toHaveLength(19);
  expect(new Set(handed.map(({ theirs }) => theirs))).toEqual(new Set([`Did it\n${said}`]));
});

it("a run with 20 long steps cuts the oldest texts first, and says so in each", () => {
  const { steps, events } = chainOf(20);
  const { handed, given } = textsFor(runOf(steps), events, "s20");
  const lengths = handed.map(({ theirs }) => theirs.length);
  // The nearest 12 are whole, the next has what is left, and the oldest have their beginning.
  expect(lengths.slice(7)).toEqual(Array.from({ length: 12 }, () => whole.length));
  expect(lengths.slice(0, 6)).toEqual(Array.from({ length: 6 }, () => 211));
  expect(lengths[6]).toBe(1879);
  for (const { theirs } of handed) expect(theirs).toMatch(/^Did it\nw+\n\[cut here\]$/);
  // The person sees the same words in "Given".
  const seen = given.flatMap((part) => (part.part === "handOff" ? [part.text] : []));
  expect(seen).toEqual(handed.map(({ theirs }) => theirs));
});

it("a step that hands something straight on stays whole, wherever it stands", () => {
  const { steps, events } = chainOf(19);
  const last = agent("last", ["s19", "s1"]);
  const { handed } = textsFor(runOf([...steps, last]), events, "last");
  const texts = new Map(handed.map(({ step, theirs }) => [step.id, theirs]));
  expect([texts.get("s1"), texts.get("s19")]).toEqual([whole, whole]);
  expect(texts.get("s2")?.length).toBe(211);
});

it("many steps that hand their words straight on share the room evenly, and up to 12 stay whole", () => {
  const lengthsFor = (count: number) => {
    const { steps, events } = chainOf(count);
    const last = agent("last", idsOf(steps));
    const { handed } = textsFor(runOf([...steps, last]), events, "last");
    return handed.map(({ theirs }) => theirs.length);
  };
  expect(lengthsFor(12)).toEqual(Array.from({ length: 12 }, () => whole.length));
  // 50,000 for 19 of them, and "[cut here]" on a line of its own.
  expect(lengthsFor(19)).toEqual(Array.from({ length: 19 }, () => 2631 + 11));
});

it("an old command keeps the end of what it printed", () => {
  const { steps, events } = chainOf(18);
  const first = check("tests", [], "npm test");
  const [begin, ...rest] = steps;
  const drawn = [first, { ...begin!, after: ["tests"] }, ...rest, reader("last", ["s18"])];
  const printed = checked("tests", 0).map((event) =>
    event.type === "checkEnded" ? { ...event, output: `${long}1 passed` } : event,
  );
  const { handed } = textsFor(runOf(drawn), [...printed, ...events], "last");
  expect(handed[0]?.ours).toBe('The command "npm test" passed.');
  expect(handed[0]?.theirs).toMatch(/^\[cut here\]\nw{192}1 passed$/);
});

it.each(["the one before it", "all others"])(
  "all that a step can be told at once is shorter than the longest message, after %s",
  (which) => {
    const { steps, events } = chainOf(18);
    const last = agent("last", which === "all others" ? idsOf(steps) : ["s18"]);
    const drawn = [...steps, last, check("tests", ["last"], "npm test")];
    const input = runOf(drawn, [{ from: "tests", backTo: "last", max: 2 }], {
      goal: "g".repeat(20_000),
    });
    const note = `The command "npm test" failed.\n\n${"o".repeat(20_000)}`;
    const back: RunEvent = { type: "sentBack", from: "tests", to: "last", round: 1, note };
    const { brief } = textsFor(input, [...events, ...did("last", 1), back], "last");
    // The app refuses a message of more than 120,000 characters, and then the step cannot start.
    // What is left is for the step's own text.
    expect(brief.length).toBeLessThan(110_000);
  },
);
