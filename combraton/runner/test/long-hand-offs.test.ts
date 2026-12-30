// How much the steps before a step hand on to it, when there are many and each says a lot.
import type { Step } from "@combraton/drawing";
import type { GivenChange } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";

import { writeBrief } from "../src/brief.ts";
import { givenParts } from "../src/given.ts";
import { type HandOff, handOffs } from "../src/hand-offs.ts";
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
const sumOf = (lengths: readonly number[]) => lengths.reduce((sum, length) => sum + length, 0);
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
  // The nearest 10 are whole, the next has what is left, and the oldest have their first 1,000.
  expect(lengths.slice(9)).toEqual(Array.from({ length: 10 }, () => whole.length));
  expect(lengths.slice(0, 8)).toEqual(Array.from({ length: 8 }, () => 1011));
  expect(sumOf(lengths)).toBe(50_000);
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
  expect(texts.get("s2")?.length).toBe(1011);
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
  expect(handed[0]?.theirs).toMatch(/^\[cut here\]\nw{992}1 passed$/);
});

// With 13 straight ones the message is longest: they fill the room, and the most others have their 1,000.
it.each([1, 13, 18])(
  "all that a step can be told at once is shorter than the longest message, with %i straight ones",
  (count) => {
    const { steps, events } = chainOf(18);
    const last = agent("last", idsOf(steps.slice(-count)));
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

it("the oldest keep their first 1,000 also when 12 straight ones fill the room, and so does the plan", () => {
  const { steps, events } = chainOf(19);
  const last = agent("last", idsOf(steps.slice(7)));
  const { handed } = textsFor(runOf([...steps, last]), events, "last");
  const lengths = handed.map(({ theirs }) => theirs.length);
  expect(lengths.slice(7)).toEqual(Array.from({ length: 12 }, () => whole.length));
  expect(lengths.slice(0, 7)).toEqual(Array.from({ length: 7 }, () => 1011));
});

it("what short straight ones leave goes to the long straight ones, and not to older steps", () => {
  const { steps } = chainOf(19);
  const events = steps.flatMap(({ id }, at) =>
    did(id, 1, { result: "Did it", said: at < 16 ? long : "w".repeat(693) }),
  );
  const last = agent("last", idsOf(steps.slice(4)));
  const { handed } = textsFor(runOf([...steps, last]), events, "last");
  const lengths = handed.map(({ theirs }) => theirs.length);
  expect(lengths.slice(0, 4)).toEqual([1011, 1011, 1011, 1011]);
  // 50,000 without the three short ones, for 12 of them.
  expect(lengths.slice(4, 16)).toEqual(Array.from({ length: 12 }, () => 3991 + 11));
  expect(lengths.slice(16)).toEqual([700, 700, 700]);
});

describe("on a second path", () => {
  /** Every second one of these is a command, so that the drawing has both kinds. */
  const mixed = (count: number, command: string) =>
    Array.from({ length: count }, (_, at) => {
      const after = at === 0 ? [] : [`s${at}`];
      return at % 2 === 1 ? check(`s${at + 1}`, after, command) : agent(`s${at + 1}`, after);
    });
  const sentence = (command: string) => `The command "${command}" passed.`;
  const taken = (steps: readonly Step[]) =>
    steps.map((step) => ({
      stepId: step.id,
      result: step.kind === "check" ? sentence(step.command) : "Did it",
      said: long,
      chatId: null,
    }));
  const again = (
    steps: readonly Step[],
    changes: readonly GivenChange[] = [],
    after = idsOf(steps.slice(-1)),
  ) => {
    const last = agent("last", after);
    const more = { reused: taken(steps), given: { stepId: "last", changes } };
    return textsFor(runOf([...steps, last], [], more), [], "last");
  };
  const lengthsOf = (handed: readonly HandOff[]) => handed.map(({ theirs }) => theirs.length);
  const handOff = (stepId: string, text: string | null): GivenChange => ({
    part: "handOff",
    stepId,
    text,
  });

  it("12 steps with long commands get the same words as ever, by the letter", () => {
    const command = "c".repeat(3000);
    const steps = Array.from({ length: 11 }, (_, at) =>
      check(`s${at + 1}`, at === 0 ? [] : [`s${at}`], command),
    );
    const { handed } = again(steps);
    const words = `${sentence(command)}\n[cut here]\n${"w".repeat(4000)}`;
    expect(handed.map(({ theirs }) => theirs)).toEqual(steps.map(() => words));
  });

  it("the step done again is told each text as long as the first time", () => {
    const command = "npm run a-long-command";
    const steps = mixed(19, command);
    const events = steps.flatMap(({ id, kind }) =>
      kind === "check"
        ? checked(id, 0).map((event) =>
            event.type === "checkEnded" ? { ...event, command, output: long } : event,
          )
        : did(id, 1, { result: "Did it", said: long }),
    );
    const drawn = [...steps, agent("last", ["s19"])];
    const first = textsFor(runOf(drawn), events, "last");
    const texts = ({ given }: typeof first) =>
      given.flatMap((part) => (part.part === "handOff" ? [part.text] : []));
    expect(texts(again(steps))).toEqual(texts(first));
  });

  it("what the person left out makes room for the others", () => {
    const { steps } = chainOf(19);
    const nearest = idsOf(steps.slice(9));
    const { handed, given, brief } = again(
      steps,
      nearest.map((id) => handOff(id, null)),
    );
    expect(lengthsOf(handed.slice(0, 9))).toEqual(steps.slice(0, 9).map(() => whole.length));
    // The person sees the same words in "Given", and what was left out is there with its mark.
    const seen = given.filter(({ part }) => part === "handOff");
    expect(seen.slice(0, 9).map(({ text }) => text)).toEqual(steps.slice(0, 9).map(() => whole));
    expect(seen.slice(9).map(({ change }) => change)).toEqual(nearest.map(() => "leftOut"));
    expect(brief.split(whole)).toHaveLength(10);
  });

  it("what the person wrote anew is never cut, and counts like one text", () => {
    const { steps } = chainOf(19);
    const own = "p".repeat(30_000);
    const { handed, brief } = again(steps, [handOff("s19", own)]);
    expect(brief).toContain(own);
    expect(lengthsOf(handed)).toEqual(lengthsOf(again(steps).handed));
  });

  it("a straight one keeps its first 1,000 also when the person wrote most of them anew", () => {
    const { steps } = chainOf(19);
    const changes = steps.slice(0, 14).map(({ id }) => handOff(id, "p".repeat(4000)));
    const { handed } = again(steps, changes, idsOf(steps));
    expect(lengthsOf(handed.slice(14))).toEqual([1011, 1011, 1011, 1011, 1011]);
  });
});
