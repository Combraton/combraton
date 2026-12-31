import type { StepView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { commandsPlain } from "../../examples/command-html.ts";
import { storyFiles, storyPaths } from "../../examples/compare-data.ts";
import { compare } from "../../examples/compare.ts";
import { fakeHost } from "../../examples/fake-host.tsx";
import { step } from "../../examples/story.ts";
import { HostContext } from "../host.ts";
import { shownSummary } from "../receipt/shown.ts";
import { TakePath } from "../receipt/take-path.tsx";
import { ComparisonTable } from "./comparison-table.tsx";
import { checkRows, fileGroups, leftOut, type Paths, pathOf } from "./facts.ts";
import { sentence } from "./sentence.ts";

/** The two paths of an example, as the screen reads them. */
function example(name: string) {
  const runs = compare.works.find((work) => work.workId === name)?.runs ?? [];
  const [first, second] = runs;
  const answers = compare.answers[name];
  if (!first || !second || !answers?.receipt || !answers.compare) throw new Error(name);
  return { first, second, answers: { receipt: answers.receipt, compare: answers.compare } };
}

// The two paths before the result of either has come.
async function read(name: string) {
  const { first, second, answers } = example(name);
  const { paths: summaries, files } = await answers.compare({ workId: name });
  const pathFor = async (run: typeof first, summary: (typeof summaries)[number]) => {
    const receipt = await answers.receipt({ runId: run.runId });
    return pathOf({ run, summary, receipt }, { value: null, problem: null });
  };
  const paths: Paths = [await pathFor(first, summaries[0]), await pathFor(second, summaries[1])];
  return { paths, files };
}

const page = async (name: string) => {
  const { paths, files } = await read(name);
  return table(paths, files);
};

const table = (paths: Paths, files: Awaited<ReturnType<typeof read>>["files"]) =>
  commandsPlain(
    renderToStaticMarkup(
      <HostContext value={fakeHost(() => undefined)}>
        <ComparisonTable paths={paths} files={files} merged={null} onPlace={() => undefined} />
      </HostContext>,
    ),
  );

const top = async (name: string) => {
  const { paths, files } = await read(name);
  return sentence(paths, files);
};

describe("the sentence on top", () => {
  it("says what was proved and how far apart the changes are", async () => {
    expect(await top("two-paths")).toBe(
      "Both paths passed “Notification tests”, and their changes differ in 5 of 6 files.",
    );
    expect(await top("one-failed")).toBe(
      "Only the first path passed “Notification tests”, and their changes differ in 5 of 6 files.",
    );
    expect(await top("nothing-proved")).toBe(
      "No command passed on either path, and their changes differ in 5 of 6 files.",
    );
    expect(await top("no-difference")).toBe(
      "Both paths passed “Notification tests”, and their changes are the same.",
    );
  });

  it("does not sum up a path that is still on its way", async () => {
    expect(await top("still-running")).toBe(
      "The new path is still working, so this is not yet the whole comparison.",
    );
  });

  it("never says which path is better", async () => {
    for (const name of ["two-paths", "one-failed", "no-difference", "sixty-files"]) {
      expect(await top(name)).not.toMatch(/better|best|worse|cleaner|simpler|recommend/i);
    }
  });
});

describe("the files", () => {
  it("are sorted by how the paths differ in them", () => {
    const groups = fileGroups(storyFiles);
    expect(groups.onlySecond.map(({ path }) => path)).toEqual(["src/parcels/update.ts"]);
    expect(groups.same.map(({ path }) => path)).toEqual(["docs/retries.md"]);
    expect([groups.different.length, groups.onlyFirst.length]).toEqual([2, 2]);
  });
});

describe("what a choice leaves out", () => {
  it("names the other path's changes, and its proofs", async () => {
    const two = await read("two-paths");
    expect(leftOut(two.paths, two.files, "first")).toEqual([
      "The new path's changes to src/parcels/update.ts",
      "The new path's version of src/notify/send.ts, test/notify/send.test.ts",
    ]);
    const failed = await read("one-failed");
    expect(leftOut(failed.paths, failed.files, "second")).toContain(
      "The proof that “Notification tests” passed",
    );
    const same = await read("no-difference");
    expect(leftOut(same.paths, same.files, "first")).toEqual([
      "Nothing: the new path has no change or proof that this one lacks",
    ]);
  });

  it("counts many files and does not fill the screen with their names", async () => {
    const { paths, files } = await read("sixty-files");
    expect(leftOut(paths, files, "first")).toEqual([
      "The new path's changes to 15 files",
      "The new path's version of 20 files",
    ]);
  });
});

describe("green", () => {
  it("is only for a command that passed on that path", async () => {
    const passed = async (name: string) =>
      checkRows((await read(name)).paths).flatMap(({ cells }) => cells.map((one) => one?.passed));
    expect(await passed("two-paths")).toEqual([true, true]);
    expect(await passed("one-failed")).toEqual([true, false]);
    expect(await passed("nothing-proved")).toEqual([false, false]);
    expect(await page("nothing-proved")).not.toContain("text-success");
  });

  it("is never for a check that the new path only took over", async () => {
    const { paths } = await read("two-paths");
    const [first, second] = paths;
    const steps = second.run.steps.map((step) =>
      step.stepId === "tests" ? { ...step, reused: true, proved: true } : step,
    );
    const taken: Paths = [first, { ...second, run: { ...second.run, steps } }];
    const cell = checkRows(taken)[0]?.cells[1];
    expect(cell?.passed).toBe(false);
    expect(cell?.look).toEqual({ word: "Not run here", tone: "quiet" });
    expect(cell?.line).toBe(second.run.steps.find((one) => one.stepId === "tests")?.line);
    expect(sentence(taken, storyFiles)).toMatch(
      /^“Notification tests” ran only on the first path,/,
    );
  });
});

// The two paths with other states of their checks, and with a second check "Lint".
async function withLint(
  first: Partial<StepView>,
  second: Partial<StepView>,
  tests: Partial<StepView> = {},
): Promise<Paths> {
  const { paths } = await read("two-paths");
  const lint = { id: "lint", name: "Lint", after: ["read"], kind: "check" as const };
  const changed = (path: Paths[number], more: Partial<StepView>, again: Partial<StepView>) => {
    const workflow = {
      ...path.run.workflow,
      steps: [...path.run.workflow.steps, { ...lint, command: "npm run lint" }],
    };
    const own = { ...step("tests", "done"), stepId: "lint", line: "The command passed." };
    const steps = path.run.steps.map((one) =>
      one.stepId === "tests" ? { ...one, ...again } : one,
    );
    return { ...path, run: { ...path.run, workflow, steps: [...steps, { ...own, ...more }] } };
  };
  return [changed(paths[0], first, {}), changed(paths[1], second, tests)];
}

const late = { proved: false, line: "Passed before the last change." };
const taken = { reused: true, proved: false, line: "Ran only on the first path." };

describe("a sentence that never says more than is proved", () => {
  it("names a check that ran on one side only", async () => {
    expect(sentence(await withLint({}, taken), storyFiles)).toBe(
      "Both paths passed “Notification tests”; “Lint” ran only on the first path. Their changes differ in 5 of 6 files.",
    );
  });

  it("does not say passed for a check that passed before the last change", async () => {
    const { paths } = await read("two-paths");
    const [first, second] = paths;
    const stale = (path: Paths[number]) => ({
      ...path,
      run: {
        ...path.run,
        steps: path.run.steps.map((one) => (one.stepId === "tests" ? { ...one, ...late } : one)),
      },
    });
    expect(sentence([stale(first), stale(second)], storyFiles)).toBe(
      "No command proves either path, and their changes differ in 5 of 6 files.",
    );
    expect(sentence([first, stale(second)], storyFiles)).toBe(
      "“Notification tests” proves the first path, not the new one, and their changes differ in 5 of 6 files.",
    );
    expect(checkRows([first, stale(second)])[0]?.cells[1]).toMatchObject({
      passed: false,
      look: { word: "Not proved", tone: "quiet" },
      line: "Passed before the last change.",
    });
  });

  it("speaks of every check as of one", async () => {
    const [first, second] = await withLint({}, {});
    const steps = second.run.steps.map((one) => ({ ...one, ...late }));
    expect(sentence([first, { ...second, run: { ...second.run, steps } }], storyFiles)).toBe(
      "Every check proves the first path, not the new one, and their changes differ in 5 of 6 files.",
    );
  });

  it("names both paths when neither is finished", async () => {
    const [first, second] = (await read("two-paths")).paths;
    const both: Paths = [
      { ...first, run: { ...first.run, state: "paused" } },
      { ...second, run: { ...second.run, state: "running" } },
    ];
    expect(sentence(both, storyFiles)).toBe(
      "The first path is paused and the new path is still working, so this is not yet the whole comparison.",
    );
  });
});

const changed = (patch: string | null) => ({ how: "changed" as const, patch });
const gone = { how: "removed" as const, patch: null };
const unreadable = [
  { path: "a.ts", first: changed("x"), second: changed("y") },
  { path: "logo.png", first: changed(null), second: changed(null) },
  { path: "data.bin", first: changed("text"), second: changed(null) },
];

describe("files that cannot be compared", () => {
  it("are counted in the sentence, and never called alike", async () => {
    const { paths } = await read("two-paths");
    expect(sentence(paths, unreadable)).toContain(
      "their changes differ in 1 of 3 files, and 2 cannot be compared.",
    );
    expect(fileGroups(unreadable).same).toEqual([]);
    expect(fileGroups([{ path: "old", first: gone, second: gone }]).same).toHaveLength(1);
    expect(fileGroups([{ path: "a", first: gone, second: changed(null) }]).different).toHaveLength(
      1,
    );
  });

  it("are named in what a choice leaves out", async () => {
    const { paths } = await read("two-paths");
    expect(leftOut(paths, unreadable, "first")).toContain(
      "The new path's version of logo.png, data.bin, which cannot be compared",
    );
  });
});

describe("the table", () => {
  it("has the command and the result of both paths", async () => {
    const html = await page("two-paths");
    for (const words of ["npm test -- notify", "38 tests passed.", "36 tests passed."]) {
      expect(html).toContain(words);
    }
  });

  it("keeps the lines of a command, and of what each agent tried", async () => {
    const { paths, files } = await read("two-paths");
    const [command, approach] = [
      "npm ci &&\n  npm test",
      "Claude Code: one queue.\nCodex: one table.",
    ];
    const typed = ({ run, summary, ...path }: Paths[number]) => {
      const steps = run.workflow.steps.map((one) =>
        one.kind === "check" ? { ...one, command } : one,
      );
      const told = shownSummary({ ...summary, approach });
      return { ...path, summary: told, run: { ...run, workflow: { ...run.workflow, steps } } };
    };
    const html = table([typed(paths[0]), typed(paths[1])], files);
    expect(html).toMatch(/whitespace-pre-wrap[^"]*">npm ci &amp;&amp;\n {2}npm test</);
    expect(html).toContain(`<p class="whitespace-pre-line">${approach}</p>`);
  });

  it("says that a cost is not known, never that it was nothing", async () => {
    const html = await page("no-cost");
    expect(html.match(/The app does not know what the agents cost\./g)).toHaveLength(2);
    expect(html).not.toContain("$0");
    expect(await page("two-paths")).toContain("without Codex, whose cost the app does not know");
    expect(storyPaths[0].cost).toBe(1.24);
  });

  it("cannot take a path that is still working", async () => {
    const { paths } = await read("still-running");
    const html = renderToStaticMarkup(
      <TakePath run={paths[1].run} paths={2} onTaken={() => undefined} />,
    );
    expect(html).toContain("It is still working.");
    expect(html).toMatch(/disabled=""[^>]*>Take the new path</);
  });
});
