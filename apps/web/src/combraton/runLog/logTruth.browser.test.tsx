// The log of all steps says only what is known, and loses nothing that the person has typed.
import "../../index.css";

import type { RunLog, RunLogEvent } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import type { Screen } from "../../../test/render";
import { aMoment } from "../liveExample";
import { item, says, second } from "./fixtures/logExamples";
import { logPage, stateOf } from "./fixtures/logPage";

const steps = { page: "steps" } as const;
const log = (screen: Screen) => screen.getByRole("region", { name: "Log" });
const button = (screen: Screen, name: string) => screen.getByRole("button", { name, exact: true });
const search = (screen: Screen, words: string) =>
  userEvent.fill(screen.getByRole("searchbox", { name: "Search all steps" }), words);
const words = (screen: Screen) => log(screen).element().textContent;

const sentence = "Use 12 hours, and tell the driver too";
const note = (screen: Screen) => screen.getByLabelText("What should be different?").first();
async function writeNote(screen: Screen) {
  await button(screen, "Send it back with a note").first().click();
  await expect.element(note(screen)).toHaveFocus();
  await userEvent.fill(note(screen), sentence);
}

describe("a note that is not sent yet", () => {
  it("stays while the person filters, searches and looks at the times", async () => {
    await using screen = await logPage("question").show(steps);
    await writeNote(screen);
    await button(screen, "Problems").click();
    await aMoment();
    await expect.element(note(screen)).toHaveValue(sentence);
    await search(screen, "queue");
    await aMoment();
    await expect.element(note(screen)).toHaveValue(sentence);
    // It is drawn anew, and leaves the keyboard where the person types.
    await expect.element(screen.getByRole("searchbox")).toHaveFocus();
    await button(screen, "Times").click();
    await button(screen, "Log").click();
    await expect.element(note(screen)).toHaveValue(sentence);
  });

  it("is the same in the drawing", async () => {
    await using screen = await logPage("question").show(steps);
    await writeNote(screen);
    await button(screen, "Back to the drawing").click();
    await expect.element(note(screen)).toHaveValue(sentence);
  });

  it("goes away when it is sent, and stays when that failed", async () => {
    let isBroken = true;
    const answer = () =>
      isBroken ? Promise.reject(new Error("No connection")) : Promise.resolve({});
    await using screen = await logPage("question", { calls: { answer } }).show(steps);
    await writeNote(screen);
    await button(screen, "Send back").click();
    await aMoment();
    await expect.element(note(screen)).toHaveValue(sentence);
    isBroken = false;
    await button(screen, "Send back").click();
    await expect.element(note(screen)).not.toBeInTheDocument();
  });
});

describe("while the log is not known", () => {
  const cannotRead = { runLog: () => Promise.reject(new Error("No connection")) };

  it("looks for what went wrong, and never says that there is nothing", async () => {
    const calls = { runLog: () => new Promise<never>(() => undefined) };
    await using screen = await logPage("done", { calls }).show(steps);
    await button(screen, "Problems").click();
    await expect.element(screen.getByText("Looking for what went wrong.")).toBeVisible();
    await search(screen, "zebra");
    await expect.element(screen.getByText("Looking for “zebra” among the problems.")).toBeVisible();
  });

  it("says so when it could not be read, also in the report", async () => {
    await using screen = await logPage("done", { calls: cannotRead }).show(steps);
    await button(screen, "Problems").click();
    await expect.element(screen.getByText(/nobody knows yet whether something/)).toBeVisible();
    await button(screen, "Copy for debugging").click();
    const report = screen.getByRole("textbox", { name: "Read it before you share it" });
    await expect.element(report).toBeVisible();
    expect(report.element()).toHaveProperty(
      "value",
      expect.stringContaining("The log of this run could not be read"),
    );
  });
});

const long = Array.from({ length: 90 }, (_, index) => `row ${index}`);
const check: RunLogEvent = {
  type: "check",
  stepId: "tests",
  round: 1,
  command: "npm test",
  exitCode: 1,
  milliseconds: 5,
  output: long.slice(-40).join("\n"),
  missing: 50,
  cutOff: false,
};
const logOf = (change: Partial<RunLog>) => ({
  runLog: async (): Promise<RunLog> => ({ chats: [], lines: [], ...change }),
});

const secret = "abcdefgh12345678";

it("says that an output is cut, and brings the rest without its keys", async () => {
  let isBroken = true;
  const live = logPage("done", {
    calls: {
      ...logOf({ lines: [{ number: 1, at: second(10), event: check }] }),
      stepDetails: async ({ runId, stepId }) => {
        if (isBroken) throw new Error("No connection");
        const output = [`TOKEN=${secret}`, ...long].join("\n");
        const command = { command: "npm test", exitCode: 1, output };
        const nothing = { memoryGiven: [], memoryText: "", notSearched: [], notes: [] };
        const rest = { brief: null, changedFiles: [], attempts: 1, ...nothing };
        return { ...rest, runId, stepId, round: 1, command };
      },
    },
  });
  await using screen = await live.show(steps);
  await search(screen, "row 3");
  await expect
    .element(screen.getByText(/Of 1 long output of a check only the end was searched/))
    .toBeVisible();
  await search(screen, "");
  await log(screen)
    .getByRole("button", { name: /^Ran npm test/ })
    .click();
  await expect.element(screen.getByText("50 lines before these are not here.")).toBeVisible();
  await button(screen, "Show all lines").click();
  await expect.element(screen.getByText("That did not work. Try again.")).toBeVisible();
  isBroken = false;
  await button(screen, "Show all lines").click();
  await expect.poll(() => words(screen)).toContain("row 3\n");
  expect(document.activeElement?.textContent).toContain("row 3\n");
  // The output is saved as it was printed, with the key.
  expect(words(screen)).toContain("TOKEN=[hidden]");
  expect(words(screen)).not.toContain(secret);
});

describe("a step that was tried again", () => {
  it("leads from each line to the chat in which it was said", async () => {
    const opened: string[] = [];
    const [old, now] = ["done-chat-build-old", "done-chat-build"];
    const chatOf = (chatId: string, from: number) => {
      return { stepId: "build", chatId, from: second(from), to: second(from + 80) };
    };
    const live = logPage("done", {
      calls: logOf({ chats: [chatOf(old, 118), chatOf(now, 300)] }),
      chats: {
        [old]: stateOf([says(old, 130, "The first try")]),
        [now]: stateOf([says(now, 310, "The second try")]),
      },
      host: { openChat: (chatId) => void opened.push(chatId) },
    });
    await using screen = await live.show(steps);
    await expect.element(log(screen).getByText("The first try")).toBeVisible();
    const name = "Build the retry queue.";
    await button(screen, `${name} An earlier try. Open its chat`).click();
    await button(screen, `${name} Open its chat`).click();
    expect(opened).toEqual([old, now]);
  });
});

it("shows a command that nobody ended, and a path from the folder of the run on", async () => {
  const chatId = "done-chat-build";
  const folder = "/tmp/runs/one/files";
  const lines = [
    item(chatId, 130, { type: "command_execution", input: "sleep 99", status: "running" }),
    item(chatId, 140, {
      type: "file_change",
      fileName: `${folder}/src/a.ts`,
      additions: 4,
      changes: [{ operation: "move", oldPath: `${folder}/src/b.ts`, path: `${folder}/src/a.ts` }],
    }),
    // The word that the step was stopped is not work that was cut short itself.
    item(chatId, 150, { type: "run_interrupt_result", message: "Stopped", status: "interrupted" }),
  ];
  const chats = { [chatId]: stateOf(lines, {}, folder) };
  await using screen = await logPage("done", { chats }).show(steps);
  await expect.poll(() => words(screen)).toContain("Run interrupted Stopped");
  await expect.element(log(screen).getByText("It did not end.")).toBeVisible();
  expect(words(screen)?.split("It did not end.")).toHaveLength(2);
  await expect.element(log(screen).getByText(/^src\/a\.ts \+4/)).toBeVisible();
  expect(words(screen)).not.toContain(folder);
  await log(screen).getByText("Changed 1 file").click();
  await expect.poll(() => words(screen)).toContain("src/b.ts");
  expect(words(screen)).not.toContain(folder);
});
