// The tab "Changes" of one step: it follows the agent while it writes, and its files open in a program.
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@combraton-base/contracts";
import type { RunView, StepDetails } from "@combraton/drawing/views";
import type { Editors, Host, LineCommentsProps } from "@combraton/web";
import { RegistryContext } from "@effect/atom-react";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { environmentThreadShells } from "../state/threads";
import { makeThreadFixture } from "../test-fixtures";
import LineComments from "./LineComments";
import { patchOf } from "./lineCommentsExample";
import { aMoment, liveExample } from "./liveExample";
import Patch from "./Patch";
import { registryWith } from "./sidebarExample";

const step = page.getByRole("complementary", { name: "Build the retry queue" });
const words = (text: string) => step.getByText(text, { exact: false });
const newer = step.getByRole("button", { name: /^The files have changed since/ });
const awayFromLines = () => step.getByRole("button", { name: "Given" }).hover();
const file = (path: string, lines: string): StepDetails["changedFiles"][number] => ({
  path,
  how: "changed",
  patch: patchOf(path, lines),
});

const here = EnvironmentId.make("panel");
const chatId = ThreadId.make("files-chat-build");
const thread = makeThreadFixture({ environmentId: here, id: chatId });
const registry = registryWith((seed) => [
  seed(environmentThreadShells.threadShellAtom(scopeThreadRef(here, chatId)), thread),
]);
const withComments = {
  LineComments: (props: LineCommentsProps) => <LineComments environmentId={here} {...props} />,
};

/** The step "build" at work, whose changes the test decides. */
function atWork(takesComments = false, drawing: Partial<Pick<Host, "Patch">> = {}) {
  let files = [file("a.ts", "@@ -4 +4 @@\n-one\n+two\n")];
  let round = 1;
  let isFailing = false;
  let asked = 0;
  const opened: unknown[] = [];
  const editors: Editors = {
    ready: [{ id: "vscode", name: "VS Code" }],
    chosen: "vscode",
    choose: () => undefined,
    open: async (one) => void opened.push(one),
    openFolder: () => Promise.resolve(),
  };
  const calls: Parameters<typeof liveExample>[1] = (base) => ({
    stepDetails: async (input) => {
      asked += 1;
      if (isFailing) throw new Error("The disk is busy.");
      return { ...(await base.stepDetails(input)), round, changedFiles: files };
    },
  });
  const example = liveExample("files", calls, {
    host: { editors, ...drawing, ...(takesComments ? withComments : {}) },
    around: (shown) => <RegistryContext value={registry}>{shown}</RegistryContext>,
  });
  const news = (filesNews: number) => (run: RunView) => ({
    ...run,
    filesNews,
    steps: run.steps.map((one) => (one.stepId === "build" ? { ...one, round } : one)),
  });
  return {
    opened,
    asked: () => asked,
    /** What fails now would go well with another try, and nobody tells the page. */
    mend: () => {
      isFailing = false;
    },
    show: async () => {
      const screen = await example.show({ stepId: "build", tab: "changes" });
      await awayFromLines();
      return screen;
    },
    tell: (at: number, next: typeof files | "fails", inRound = 1) => {
      round = inRound;
      isFailing = next === "fails";
      if (next !== "fails") files = next;
      example.change(news(at));
    },
  };
}

describe("the changes of a step", () => {
  it("follow its agent while it works, and only then", async () => {
    const { show, tell, asked } = atWork();
    await using _screen = await show();
    await expect.element(words("a.ts, changed")).toBeVisible();
    tell(1, [file("b.ts", "@@ -1 +1 @@\n-one\n+two\n")]);
    await expect.element(words("b.ts, changed")).toBeVisible();
    await step.getByRole("button", { name: "Given" }).click();
    await aMoment();
    const before = asked();
    tell(2, []);
    await aMoment();
    expect(asked()).toBe(before);
  });

  it("stay under a problem, until they can be read again", async () => {
    const { show, tell } = atWork();
    await using _screen = await show();
    await expect.element(words("a.ts, changed")).toBeVisible();
    tell(1, "fails");
    await expect.element(step.getByRole("alert")).toBeVisible();
    await expect.element(words("a.ts, changed")).toBeVisible();
    tell(2, [file("c.ts", "@@ -1 +1 @@\n-one\n+two\n")]);
    await expect.element(words("c.ts, changed")).toBeVisible();
    await expect.element(step.getByRole("alert")).not.toBeInTheDocument();
  });

  it("are asked for again on a click after a problem", async () => {
    const { show, tell, mend } = atWork();
    await using _screen = await show();
    tell(1, "fails");
    await expect.element(step.getByRole("alert")).toBeVisible();
    mend();
    await step.getByRole("button", { name: "Try again" }).click();
    await expect.element(step.getByRole("alert")).not.toBeInTheDocument();
  });

  it.each([false, true])("show signs that turn a name round, with comments: %s", async (takes) => {
    const { show, tell } = atWork(takes, { Patch });
    await using _screen = await show();
    const lines = "@@ -1 +1 @@\n-one\n+two\n";
    tell(1, [file("report\u202Etxt.sh", lines), { ...file("no\u202Eno", lines), patch: null }]);
    await expect.element(words("report<U+202E>txt.sh").first()).toBeVisible();
    await expect.element(words("no<U+202E>no").first()).toBeVisible();
    await expect.element(words("\u202E")).not.toBeInTheDocument();
  });

  it("say when only the end of a line is another one", async () => {
    const { show, tell } = atWork(true);
    await using _screen = await show();
    tell(1, [file("b.ts", "@@ -1 +1 @@\n-one\n+one\r\n")]);
    await expect.element(words("In some lines, only the line end changed.")).toBeVisible();
    await expect.element(words("U+000D")).not.toBeInTheDocument();
  });

  it("open in a program at their first line", async () => {
    const { show, opened } = atWork();
    await using _screen = await show();
    await step.getByRole("button", { name: /^Open at line 4/ }).click();
    const where = { kind: "run", runId: "files-run-1" };
    expect(opened).toEqual([{ where, path: "a.ts", line: 4 }]);
  });
});

describe("somebody who is busy in the lines", () => {
  it("is not disturbed by newer ones, and gets them on a click", async () => {
    const { show, tell } = atWork();
    await using _screen = await show();
    const lines = words("a.ts, changed");
    await lines.hover();
    tell(1, [file("a.ts", "@@ -1 +1 @@\n-one\n+newer\n")]);
    await expect.element(newer).toBeVisible();
    await expect.element(words("+newer")).not.toBeInTheDocument();
    await newer.click();
    await expect.element(words("+newer")).toBeVisible();
    await expect.element(newer).not.toBeInTheDocument();
  });

  it("gets the lines of a new round at once", async () => {
    const { show, tell } = atWork();
    await using _screen = await show();
    await words("a.ts, changed").hover();
    tell(1, [file("b.ts", "@@ -1 +1 @@\n-one\n+two\n")], 2);
    await expect.element(words("b.ts, changed")).toBeVisible();
    await expect.element(newer).not.toBeInTheDocument();
  });

  it("keeps the place of a comment that is not finished", async () => {
    const { show, tell } = atWork(true);
    await using screen = await show();
    await screen.getByText("two", { exact: true }).click();
    const field = screen.getByRole("textbox", { name: /^Comment on/ });
    await userEvent.fill(field, "Not finished");
    const before = field.element().getBoundingClientRect().top;
    await awayFromLines();
    const above = "@@ -1 +1,2 @@\n-old\n+new one\n+new two\n";
    tell(1, [file("a.ts", `${above}@@ -4 +5 @@\n-one\n+two\n`)]);
    await expect.element(newer).toBeVisible();
    await expect.element(field).toHaveValue("Not finished");
    await expect.element(field).toHaveFocus();
    expect(field.element().getBoundingClientRect().top).toBe(before);
  });
});
