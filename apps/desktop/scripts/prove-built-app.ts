// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-console -- standalone script with no Effect runtime: drives the built app from outside
// Starts the built Combraton.app the way the Dock does, in a made up home folder: takes pictures,
// sends a message to the free replay agent, opens every settings page and writes down every address
// the app asked for. `node apps/desktop/scripts/prove-built-app.ts --out <folder>`. Its window shows
// on the screen for about a minute.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeTimersPromises from "node:timers/promises";
import * as NodeUtil from "node:util";
import type { Page } from "playwright-core";

import { prepareRun, readIfThere, root, STEP_TIMEOUT_MS, until } from "./built-app.ts";

const FIRST_MESSAGE = "Show me a short tour";
const SECOND_MESSAGE = "Show me the tour once more";

const { values } = NodeUtil.parseArgs({
  options: {
    app: { type: "string", default: "release/desktop/mac-arm64/Combraton.app" },
    out: { type: "string" },
  },
});
if (!values.out)
  throw new Error("Usage: prove-built-app.ts --out <folder> [--app <Combraton.app>]");
const run = await prepareRun({ app: values.app, out: values.out });

const picture = (page: Page, name: string) =>
  page.screenshot({ path: NodePath.join(run.out, `${name}.png`) });

/** Sends a second message from the window's own composer and gives the answer it shows. */
async function chat(page: Page) {
  run.command("project", "add", run.project);
  const agent = ["--provider", "devReplay", "--model", "showcase", "--wait"];
  run.command("thread", "start", run.project, FIRST_MESSAGE, ...agent);
  // A new home opens on the welcome page, which the stand-ins cannot pass.
  await page.getByText("Start without an agent").click({ timeout: STEP_TIMEOUT_MS });
  await page.locator("li[data-thread-item]").first().click({ timeout: STEP_TIMEOUT_MS });
  const answers = page.locator('[data-message-role="assistant"]');
  await answers.first().waitFor({ timeout: STEP_TIMEOUT_MS });
  const before = await answers.count();
  const composer = page.locator('[contenteditable="true"]').last();
  await composer.click();
  await composer.pressSequentially(SECOND_MESSAGE);
  await composer.press("Enter");
  await until("a second answer", async () => (await answers.count()) > before);
  let last = "";
  await until("the answer to end", async () => {
    await NodeTimersPromises.setTimeout(3000);
    const now = await answers.last().innerText();
    const ended = now === last && now !== "";
    last = now;
    return ended;
  });
  await picture(page, "chat");
  return last;
}

/** Opens each settings page that the web app has, and keeps a picture of each. */
async function openSettings(page: Page) {
  const pages = NodeFS.readdirSync(NodePath.join(root, "apps/web/src/routes"))
    .map((file) => /^_chat\.settings\.([\w-]+)\.tsx$/.exec(file)?.[1])
    .filter((name) => name !== undefined);
  for (const name of pages) {
    // The desktop app keeps the page's address after `#`.
    await page.evaluate((path) => {
      location.hash = path;
    }, `/settings/${name}`);
    await NodeTimersPromises.setTimeout(1500);
    const shown = new URL(page.url()).hash;
    if (!shown.startsWith("#/settings")) throw new Error(`Settings ${name} did not open: ${shown}`);
    await picture(page, `settings-${name}`);
  }
  return pages.length;
}

try {
  const { browser, page } = await run.start();
  const replayModels = NodePath.join(run.dataFolder, "caches/devReplay.json");
  await until("the replay agent", () => readIfThere(replayModels).includes("showcase"));
  await page.waitForLoadState("load");
  await NodeTimersPromises.setTimeout(3000);
  await picture(page, "first-window");
  console.log(`Window title: ${await page.title()}`);
  const answer = await chat(page);
  console.log(`The agent answered:\n${answer}\n`);
  console.log(`Settings pages opened: ${await openSettings(page)}`);
  const cache = readIfThere(NodePath.join(run.dataFolder, "userdata/shell-environment-cache.json"));
  console.log(`PATH from the slow login shell was found: ${cache.includes("/home/tools")}`);
  await browser.close().catch(() => {});
} finally {
  await run.finish();
}
