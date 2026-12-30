// No page of a run shows a key, whoever wrote it. The server hides most of them. What it leaves whole,
// because agents work from it or the person edits it, carries one here in every field of words.
import { keysHidden, type Workflow } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";
import type { AskChat, ChatProblem, WorkPlace } from "@combraton/web";
import { expect, it } from "vite-plus/test";

import { aMoment, liveExample } from "./liveExample";
import { nextMorning as dueAt, panel, scheduleExample, tall, tuesday } from "./scheduleExample";

// Put together here, so that no file of ours holds anything that looks like a real key.
const key = ["sk", "ant", "Zq7Vn2Kdabcdefghijklmnopqrstuvwx"].join("-");
const told = `it broke with ${key} in it`;

// The fields in which a person, an agent or a program writes words. Commands are not among them,
// because the person has to see what runs.
const fields = new Set(
  "about asked brief gives goal line name note output question quote result said say summary text title useWhen what why".split(
    " ",
  ),
);
// The last lines of a command never leave the server with a key, which `last-lines.test.ts` shows.
const isClean = (name: string) => name === "lastLines";
const inside = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(inside);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([name, one]) => {
      if (isClean(name)) return [name, one];
      return [name, typeof one === "string" && fields.has(name) ? `${one} ${told}` : inside(one)];
    }),
  );
};
const withKey = <Value,>(value: Value): Value => inside(value) as Value;

const withKeyInRuns = <Told extends Pick<WorkView, "runs">>(of: Told): Told => ({
  ...of,
  runs: of.runs.map((run) => ({
    ...run,
    goal: `The goal of this run. ${told}`,
    workflow: withKey(run.workflow),
    branchedFrom: withKey(run.branchedFrom),
  })),
});
const ofWork = (work: WorkView): WorkView => ({
  ...withKeyInRuns(work),
  goal: `${work.goal} ${told}`,
  workflow: withKey(work.workflow),
});

const problem: ChatProblem = {
  kind: "told",
  subject: told,
  exitCode: null,
  output: told,
  resetsAt: null,
};

const line = { at: "2026-12-24T10:06:00.000Z", text: told };
const chat: AskChat = {
  isLoaded: true,
  isUpToDate: true,
  hasFailed: false,
  lines: [
    { ...line, key: "asked", who: "person", isWaiting: false },
    { ...line, key: "said", who: "agent", agent: "claude", answers: "asked", lookedAt: [] },
    { ...line, key: "failed", who: "problem" },
  ],
  earlier: null,
  by: null,
  answersSince: null,
  looksAt: [],
  stop: async () => undefined,
};

/** Each text and each attribute of the page that holds the key. */
function shownKeys(): readonly string[] {
  return [...document.body.querySelectorAll("*")].flatMap((element) => {
    const attributes = [...element.attributes].filter(({ value }) => value.includes(key));
    const texts = [...element.childNodes].filter(
      (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.includes(key),
    );
    const where = `${element.closest("[aria-label]")?.ariaLabel ?? ""} <${element.localName}>`;
    return [
      ...attributes.map(({ name, value }) => `${where} ${name}: ${value}`),
      ...texts.map((node) => `${where} ${node.textContent}`),
    ];
  });
}

// Opens each tab and each part of the page that is closed, one after the other. What the person edits
// has to stay as it is, so no field is opened.
async function everyPart(look: () => void) {
  const parts = "[role='tab'], [aria-pressed], [aria-expanded='false'], summary";
  const done = new Set<string>();
  // A part that shows a time or a count has another name each time.
  const nameOf = (one: HTMLElement) =>
    `${one.ariaLabel ?? ""} ${one.textContent}`.replace(/\d+/g, "").trim();
  const isNext = (one: HTMLElement) =>
    !done.has(nameOf(one)) && !one.ariaHasPopup && !/^(?:Edit|Change)/.test(nameOf(one));
  const most = 60;
  while (done.size < most) {
    look();
    const next = [...document.querySelectorAll<HTMLElement>(parts)].find(isNext);
    if (!next) return;
    done.add(nameOf(next));
    next.click();
    await aMoment();
  }
}

it("an error with a key, which the step tells without it, stands there once", async () => {
  const same = { ...problem, output: null };
  const live = liveExample("agent-failed", undefined, {
    host: { ChatProblems: ({ children }) => children([same], true) },
  });
  live.change((run) => ({
    ...run,
    steps: run.steps.map((step) =>
      step.stepId === "build" ? { ...step, line: keysHidden(told) } : step,
    ),
  }));
  await using screen = await live.show({ stepId: "build" });
  await expect.element(screen.getByRole("region", { name: "What went wrong" })).toBeVisible();
  const last = screen.getByRole("region", { name: "The last thing that failed in this chat" });
  expect(last.elements()).toHaveLength(0);
});

it("a template of such a run is saved with the words as they are, not as they are shown", async () => {
  const kept: Workflow[] = [];
  const live = liveExample("done", (base) => ({
    saveTemplate: (input) => {
      kept.push(input.workflow);
      return base.saveTemplate(input);
    },
  }));
  live.changeWork(ofWork);
  await using screen = await live.show({ whole: "plan" });
  await screen.getByRole("button", { name: "Save as template" }).click();
  await screen.getByRole("button", { name: "Make a template of it" }).click();
  await screen.getByRole("textbox", { name: "Name", exact: true }).fill("Retry messages");
  await screen.getByRole("button", { name: "Save template" }).click();
  await expect.poll(() => kept.length).toBe(1);
  const saved = JSON.stringify(kept[0]!.steps);
  expect(saved).toContain(key);
  expect(saved).not.toContain("[hidden]");
});

it("before a schedule is switched on again, a key stands only in the command that will run", async () => {
  using _time = tuesday();
  const example = scheduleExample({ name: "schedule-on" });
  const command = `API_KEY=${key} pnpm install`;
  const old = { stepId: "old", command: `./old --with ${key}` };
  // The sentences as the server sends them, which hides keys in them.
  const said = keysHidden(`The command that gets a new folder ready is “${command}” now.`);
  example.would({ commands: [{ stepId: null, command }] });
  example.changed([said], { commands: [old] });
  example.isKnown({ nextAt: null, paused: { why: "folderSetupChanged", text: said, at: dueAt } });
  await using _screen = await example.show({ page: "schedule" }, undefined, tall);
  await expect.element(panel.getByText(said)).toBeVisible();
  await expect.element(panel.getByText("./old --with [hidden]")).toBeVisible();
  expect(document.querySelector('[data-agreed="prepare"] code')?.textContent).toBe(command);
  expect(shownKeys()).toHaveLength(1);
});

const pages: readonly (readonly [string, Partial<WorkPlace>])[] = [
  ["done", { page: "drawing" }],
  ["done", { page: "steps" }],
  ["done", { page: "receipt" }],
  ["agent-failed", { stepId: "build" }],
  ["second-round", { stepId: "build" }],
  ["failed", { stepId: "tests" }],
  ["question", { page: "needsYou" }],
  ["agent-offers", { page: "needsYou" }],
  ["two-paths", { page: "drawing" }],
  ["two-paths", { page: "compare" }],
  ["paths-given", { page: "compare" }],
  ["runs", { whole: "runs" }],
  ["runs", { runId: "runs-run-3", whole: "plan" }],
  ["done", { page: "again" }],
  ["done", { page: "from", stepId: "build" }],
  ["from-step", { stepId: "plan" }],
];

it.each(pages)("a run with a key in all its words shows it nowhere: %s %o", async (name, at) => {
  const live = liveExample(
    name,
    (base) => ({
      stepDetails: async (input) => withKey(await base.stepDetails(input)),
      receipt: async (input) => withKey(await base.receipt(input)),
      runResult: async (input) => withKey(await base.runResult(input)),
      showRun: async (input) => withKeyInRuns(await base.showRun(input)),
      toRunAgain: async (input) => withKey(await base.toRunAgain(input)),
      startPlaces: async (input) => {
        const { places, ...told } = withKey(await base.startPlaces(input));
        return { ...told, places: places.map((one) => ({ ...one, saidLater: [told.goal] })) };
      },
    }),
    {
      host: {
        ChatProblems: ({ children }) => children([problem], true),
        WorkflowChat: ({ children }) => children(chat),
      },
    },
  );
  live.changeWork(ofWork);
  await using screen = await live.show(at);
  await expect.element(screen.getByText(/\[hidden\]/).first()).toBeInTheDocument();
  const found = new Set<string>();
  await everyPart(() => shownKeys().forEach((one) => found.add(one)));
  expect([...found]).toEqual([]);
});
