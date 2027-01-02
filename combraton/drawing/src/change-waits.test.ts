// Before a person says yes to a change they must read what no longer waits for them, for a check or for a
// review, and which of their answers are other ones.
import { describe, expect, it } from "vite-plus/test";

import { agent, check, drawing, madeBy, question, review } from "../test/random-drawings.ts";
import { carryOver } from "./carry-over.ts";
import { describeChange, describeChanges } from "./change.ts";
import { describeLostGuards } from "./change-waits.ts";
import { isGuard, stepsBefore } from "./order.ts";
import { givesUp, type Step, type Workflow } from "./workflow.ts";

const build = agent("build", []);
const looks = review("review", ["build"]);
const tests = check("tests", ["review"]);
const decide = question("decide", ["tests"]);
const now = drawing([build, looks, tests, decide, check("sync", ["decide"])]);

describe("a step that no longer waits", () => {
  it("is told before everything else, the question first", () => {
    const to = drawing([build, looks, tests, decide, check("sync", ["review"])]);
    expect(describeChanges(now, to)).toEqual([
      "“sync” no longer waits for your answer to “decide”.",
      "“sync” no longer waits for the check “tests”.",
      "“sync” now runs while the tests run.",
    ]);
    expect(describeChange(now, to)).toBe(
      "“sync” no longer waits for your answer to “decide”, and 2 more changes.",
    );
    expect(describeLostGuards(now, to)).toEqual([
      {
        stepId: "sync",
        about: "waits",
        text: "“sync” no longer waits for your answer to “decide”.",
      },
      { stepId: "sync", about: "waits", text: "“sync” no longer waits for the check “tests”." },
    ]);
  });

  it("is told over several steps, also when only a step in between is gone", () => {
    const from = drawing([
      build,
      question("decide", ["build"]),
      agent("pack", ["decide"]),
      check("sync", ["pack"]),
      check("tell", ["sync"]),
    ]);
    const to = drawing([
      build,
      question("decide", ["build"]),
      check("sync", ["build"]),
      check("tell", ["sync"]),
    ]);
    expect(describeChanges(from, to)[0]).toBe(
      "“sync” and “tell” no longer wait for your answer to “decide”.",
    );
  });

  it("is told once for a review that is gone, with every step that waited for it", () => {
    const rest = ["tests", "types", "style"];
    const drawn = (first: string) =>
      drawing([
        build,
        ...(first === "review" ? [looks] : []),
        agent("clean", [first]),
        ...rest.map((id) => check(id, ["clean"])),
        question("decide", rest),
      ]);
    const [before, after] = [drawn("review"), drawn("build")];
    const text =
      "“clean”, “tests”, “types”, “style” and “decide” no longer wait for the review “review”.";
    expect(describeLostGuards(before, after)).toEqual([{ stepId: "clean", about: "waits", text }]);
    expect(describeChanges(before, after)[0]).toBe(text);
  });

  it("is told of steps and guards without a name, without empty quotes", () => {
    const bare = (step: Step): Step => ({ ...step, name: " " });
    const from = drawing([
      build,
      bare(looks),
      bare(check("one", ["review"])),
      check("two", ["review"]),
      bare(check("three", ["review"])),
    ]);
    const to = drawing(from.steps.map((step) => ({ ...step, after: [] })));
    expect(describeLostGuards(from, to).map(({ text }) => text)).toEqual([
      "“two” and 2 steps without a name no longer wait for a review without a name.",
    ]);
    const single = drawing([build, looks, bare(check("one", ["review"]))]);
    const alone = drawing([build, looks, bare(check("one", ["build"]))]);
    expect(describeLostGuards(single, alone).map(({ text }) => text)).toEqual([
      "A step without a name no longer waits for the review “review”.",
    ]);
  });

  it("is told when the question is gone, and the short form does not say it twice", () => {
    const to = drawing([build, looks, tests, check("sync", ["tests"])]);
    expect(describeChanges(now, to)).toEqual([
      "“sync” no longer waits for your answer to “decide”.",
      "You are no longer asked before “sync” starts.",
    ]);
    expect(describeChange(now, to)).toBe("You are no longer asked before “sync” starts.");
  });

  it("is told of a step that becomes one of another kind", () => {
    const to = drawing([build, looks, tests, decide, agent("sync", ["tests"])]);
    expect(describeChanges(now, to)[0]).toBe("“sync” no longer waits for your answer to “decide”.");
  });

  it("is not told when it waits for the same by another way", () => {
    const to = drawing([
      build,
      looks,
      tests,
      decide,
      agent("pack", ["decide"]),
      check("sync", ["pack"]),
    ]);
    expect(describeLostGuards(now, to)).toEqual([]);
  });
});

describe("a loop that no longer covers a step", () => {
  const loops = [{ from: "tests", backTo: "build", max: 2 }];

  it("is told, also when the loop itself stays as it is", () => {
    const docs = (after: string) => agent("docs", [after]);
    const from = drawing([build, docs("build"), check("tests", ["docs"]), decide], loops);
    const to = drawing([build, check("tests", ["build"]), decide, docs("decide")], loops);
    expect(describeChanges(from, to)[0]).toBe("The loop of “tests” no longer covers “docs”.");
    expect(describeLostGuards(from, to)).toEqual([
      { stepId: "docs", about: "loop", text: "The loop of “tests” no longer covers “docs”." },
    ]);
  });

  it("is told of each step when it goes back less far or not at all", () => {
    const from = drawing(now.steps, loops);
    const nearer = drawing(now.steps, [{ from: "tests", backTo: "review", max: 2 }]);
    expect(describeChanges(from, nearer)).toContain(
      "The loop of “tests” no longer covers “build”.",
    );
    expect(describeChange(from, nearer)).toBe("“tests” now goes back to “review”.");
    expect(describeChanges(from, now)).toContain(
      "The loop of “tests” no longer covers “build” and “review”.",
    );
    expect(describeChange(from, now)).toBe("“tests” no longer sends the work back.");
  });
});

describe("the answers of a question", () => {
  const asks = (...answers: readonly (readonly [string, "continue" | "end"])[]) =>
    drawing([
      build,
      question(
        "decide",
        ["build"],
        "Good?",
        answers.map(([say, then]) => ({ say, then })),
      ),
    ]);
  const keep = ["Keep it", "continue"] as const;
  const stop = ["Stop here", "end"] as const;

  it.each<[string, Workflow, Workflow, readonly string[]]>([
    [
      "the one that stopped the work is gone",
      asks(keep, stop),
      asks(keep, ["Keep it all", "continue"]),
      [
        "At “decide” you can no longer choose “Stop here”, which ended the work.",
        "At “decide” you can now choose “Keep it all”, which lets the work go on.",
      ],
    ],
    [
      "one comes that stops the work",
      asks(keep),
      asks(keep, stop),
      ["At “decide” you can now choose “Stop here”, which ends the work."],
    ],
    [
      "no other one goes on any more, so that this one stops nothing",
      asks(keep, stop),
      asks(stop),
      [
        "At “decide”, “Stop here” now lets the work go on.",
        "At “decide” you can no longer choose “Keep it”, which let the work go on.",
      ],
    ],
    [
      "only their order is another one",
      asks(keep, stop),
      asks(stop, keep),
      ["At “decide” the answers now stand in another order: “Stop here” or “Keep it”."],
    ],
  ])("are told when %s", (_name, before, after, said) => {
    expect(describeChanges(before, after)).toEqual(said);
  });
});

const names = (text: string) => [...text.matchAll(/“([^”]+)”/gu)].map(([, name = ""]) => name);

/** What the sentences say of waiting, of loops and of answers, in the words of this test. */
const told = (sentences: readonly string[]) =>
  sentences
    .flatMap((sentence): readonly string[] => {
      const all = names(sentence);
      if (/ no longer waits? for /u.test(sentence)) {
        return all.slice(0, -1).map((step) => `${step} without ${all.at(-1)}`);
      }
      if (sentence.startsWith("The loop of ")) {
        return all.slice(1).map((step) => `${step} not in the loop of ${all[0]}`);
      }
      const [asked, say] = all;
      const does = /(ended|ends) the work\.$/u.test(sentence) ? "ends" : "goes on";
      if (/you can no longer choose/u.test(sentence)) return [`${asked} lost ${say}, ${does}`];
      if (/you can now choose/u.test(sentence)) return [`${asked} got ${say}, ${does}`];
      return /^At .*, “/u.test(sentence) ? [`${asked}: ${say} now ${does}`] : [];
    })
    .toSorted();

/** Everything between a step and where its loops go back to, found by walking along each arrow. */
const coveredBy = ({ steps, loops }: Workflow, from: string): ReadonlySet<string> => {
  const ways = (id: string, to: string): readonly (readonly string[])[] =>
    id === to
      ? [[id]]
      : (steps.find((step) => step.id === id)?.after ?? []).flatMap((next) =>
          ways(next, to).map((way) => [id, ...way]),
        );
  const all = loops
    .filter((loop) => loop.from === from)
    .flatMap(({ backTo }) => ways(from, backTo));
  return new Set(all.flat().filter((id) => id !== from));
};

const answersIn = (before: Step, after: Step): readonly string[] => {
  if (before.kind !== "question" || after.kind !== "question") return [];
  const does = ({ answers }: typeof before, say: string) => {
    const found = answers.find((answer) => answer.say === say);
    return found && (givesUp(answers, found) ? "ends" : "goes on");
  };
  return ["Yes", "No", "Later"].flatMap((say) => {
    const [was, is] = [does(before, say), does(after, say)];
    if (was === is) return [];
    if (is === undefined) return [`${before.id} lost ${say}, ${was}`];
    return [was === undefined ? `${after.id} got ${say}, ${is}` : `${after.id}: ${say} now ${is}`];
  });
};

/** What a person has to be told, worked out from the two drawings and not from our sentences. */
function toTell(before: Workflow, after: Workflow): readonly string[] {
  const [then, next] = [stepsBefore(before), stepsBefore(after)];
  const same = before.steps.flatMap((old) =>
    after.steps.filter(({ id }) => id === old.id).map((step) => [old, step] as const),
  );
  const stays = (guard: Step) =>
    same.some(([old, step]) => old === guard && old.kind === step.kind);
  const guards = before.steps.filter(isGuard);
  const waits = same.flatMap(([{ id }]) =>
    guards
      .filter((guard) => then.get(id)?.has(guard.id))
      .filter((guard) => !stays(guard) || !next.get(id)?.has(guard.id))
      .map((guard) => `${id} without ${guard.id}`),
  );
  const loops = before.steps.filter(stays).flatMap(({ id: from }) => {
    const covered = coveredBy(after, from);
    return [...coveredBy(before, from)]
      .filter((id) => same.some(([old]) => old.id === id) && !covered.has(id))
      .map((id) => `${id} not in the loop of ${from}`);
  });
  return [...waits, ...loops, ...same.flatMap(([old, step]) => answersIn(old, step))].toSorted();
}

it("says all of it and nothing untrue, in 4,000 random changes and in their parts", () => {
  const count = { without: 0, loop: 0, lost: 0, got: 0, now: 0 };
  for (let seed = 1; seed <= 4000; seed += 1) {
    const { from, to, now: present, last, isBack } = madeBy(seed);
    const begun = last === null ? [] : [...(stepsBefore(present).get(last) ?? []), last];
    const { workflow: part } = carryOver({ from, to, now: present, begun, isBack });
    for (const [before, after] of [
      [from, to],
      [to, from],
      [present, part],
    ] as const) {
      const sentences = describeChanges(before, after);
      const wanted = toTell(before, after);
      expect(told(sentences), `drawing ${seed}`).toEqual(wanted);
      for (const kind of ["without", "loop", "lost", "got", "now"] as const) {
        count[kind] += wanted.filter((one) => one.includes(` ${kind} `)).length;
      }
      const isWait = (sentence: string) => / no longer waits? for /u.test(sentence);
      const waits = sentences.filter(isWait);
      expect(sentences.slice(0, waits.length), `drawing ${seed}`).toEqual(waits);
      const marked = describeLostGuards(before, after).map(({ text }) => text);
      expect(told(marked), `drawing ${seed}`).toEqual(
        wanted.filter((one) => / without | not in the loop /u.test(one)),
      );
    }
  }
  // Otherwise this test would look at nothing.
  for (const [kind, much] of Object.entries(count)) expect(much, kind).toBeGreaterThan(200);
});
