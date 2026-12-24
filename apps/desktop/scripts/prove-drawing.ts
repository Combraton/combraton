// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-console -- standalone script with no Effect runtime: drives the built app from outside
// Drives a drawing through the built Combraton.app in a made up home: a template, a run, a question
// while the window is closed, a link back to it and the receipt. No paid agent is used. The close
// button and the sheet on it are macOS's own, so it asks you to press them.
// `node apps/desktop/scripts/prove-drawing.ts --out <folder>`
import * as NodeAssert from "node:assert/strict";
import * as NodeChildProcess from "node:child_process";
import * as NodePath from "node:path";
import * as NodeTimersPromises from "node:timers/promises";
import * as NodeUtil from "node:util";
import type { Page } from "playwright-core";

import { prepareRun, readIfThere, STEP_TIMEOUT_MS, until } from "./built-app.ts";

const { values } = NodeUtil.parseArgs({
  options: {
    app: { type: "string", default: "release/desktop/mac-arm64/Combraton.app" },
    out: { type: "string" },
  },
});
if (!values.out) throw new Error("Usage: prove-drawing.ts --out <folder> [--app <Combraton.app>]");

const NAME = "Prove, then decide";
// oxlint-disable unicorn/no-thenable -- "then" is a word of the workflow format
// A command that takes long enough to close the window before the question comes.
const template = {
  format: "combraton.workflow/1",
  name: NAME,
  summary: "A command proves something, then you decide whether to keep it.",
  useWhen: "For the proof of the app.",
  blanks: [],
  steps: [
    {
      id: "proof",
      kind: "check",
      name: "Prove that it works",
      command: "sleep 30 && echo ok > proof.txt",
      after: [],
    },
    {
      id: "decide",
      kind: "question",
      name: "Decide what happens",
      question: "Do you want to keep this work?",
      answers: [
        { say: "Keep it", then: "continue" },
        { say: "Throw it away", then: "end" },
      ],
      after: ["proof"],
    },
  ],
  loops: [],
};

const run = await prepareRun({
  app: values.app,
  out: values.out,
  files: { ".combraton/workflows/proof.json": `${JSON.stringify(template, null, 2)}\n` },
});

const picture = (page: Page, name: string) =>
  page.screenshot({ path: NodePath.join(run.out, `${name}.png`) });

/** The number on the Dock icon, as macOS tells it, or "" for none. */
function dockNumber(pid: number) {
  const ask = (...args: string[]) =>
    NodeChildProcess.execFileSync("lsappinfo", args, { encoding: "utf8" }).trim();
  return (
    /"label"="([^"]*)"/.exec(ask("info", "-only", "StatusLabel", ask("find", `pid=${pid}`)))?.[1] ??
    ""
  );
}

/** Keeps what the page asks macOS to say, in place of saying it: nothing reaches the real Mac. */
const noteMessages = (page: Page) =>
  page.evaluate(() => {
    const said: unknown[] = [];
    Object.assign(window, { said });
    Object.assign(window, {
      Notification: class {
        static permission = "granted";
        static requestPermission = async () => "granted";
        constructor(title: string, options?: NotificationOptions) {
          const inFront = document.visibilityState === "visible" && document.hasFocus();
          said.push({ title, body: options?.body, inFront });
        }
        addEventListener() {}
        close() {}
      },
    });
  });

async function startRun(page: Page) {
  run.command("project", "add", run.project);
  await page.getByText("Start without an agent").click({ timeout: STEP_TIMEOUT_MS });
  await page.getByText("Workflow", { exact: true }).click({ timeout: STEP_TIMEOUT_MS });
  await page.getByText(NAME).click({ timeout: STEP_TIMEOUT_MS });
  await page.getByRole("button", { name: "Show the drawing" }).click();
  await page.getByRole("button", { name: "Run", exact: true }).click({ timeout: STEP_TIMEOUT_MS });
  // The first run of a project asks how to make its new folder ready.
  await page.getByRole("button", { name: "Save and run" }).click({ timeout: STEP_TIMEOUT_MS });
  await noteMessages(page);
  await page.getByRole("button", { name: "Yes" }).click({ timeout: STEP_TIMEOUT_MS });
  await picture(page, "tell-me");
}

async function finishRun(page: Page) {
  await page.getByRole("button", { name: /Keep it/ }).click({ timeout: STEP_TIMEOUT_MS });
  await page.getByRole("button", { name: "Receipt", exact: true }).click();
  await page.getByRole("button", { name: "Copy as text" }).waitFor({ timeout: STEP_TIMEOUT_MS });
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await NodeTimersPromises.setTimeout(1000);
    await picture(page, `receipt-${colorScheme}`);
  }
}

try {
  const app = await run.start();
  const pid = app.child.pid ?? 0;
  const replayModels = NodePath.join(run.dataFolder, "caches/devReplay.json");
  await until("the replay agent", () => readIfThere(replayModels).includes("showcase"));
  await app.page.waitForLoadState("load");
  await startRun(app.page);
  const route = new URL(app.page.url()).hash.slice(2);
  // While this script is connected, the page counts as in front. So it lets go of the window.
  await app.browser.close();
  console.log(">> Now close the window with its red button, then press OK.");
  await until("the question", () => dockNumber(pid) === "1");
  console.log("The Dock icon shows 1.");
  const { browser, page } = await app.connect();
  const said = await page.evaluate(() => ("said" in window ? window.said : []));
  console.log(`Asked of macOS: ${JSON.stringify(said)}`);
  NodeAssert.partialDeepStrictEqual(said, [
    { title: "Combraton" },
    // The project's name and our own words only: it can stand on a locked screen.
    { title: "project: a workflow needs you", body: "", inFront: false },
  ]);
  await page.evaluate(() => {
    location.hash = "/settings/general";
  });
  run.open(`combraton://${route}`);
  await until("the link to open the run", () => page.url().endsWith(route));
  console.log("The link opened the run.");
  await finishRun(page);
  await until("the Dock number to go", () => dockNumber(pid) === "");
  console.log("The question is answered, the receipt is open and the Dock icon shows nothing.");
  await browser.close();
} finally {
  await run.finish();
}
