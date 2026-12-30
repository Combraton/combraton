// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-console -- A plain script with no Effect runtime.
// Takes a picture of one example. The README of this package lists the options.
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";

import { chromium } from "playwright";
import { createServer } from "vite-plus";

const usage =
  "node combraton/web/examples/picture.ts <example> <file.png> [--dark] [--width 1440] [--height 900] [--press Stop] [--page compare] [--step build] [--whole plan]";

async function picture() {
  const { values, positionals } = NodeUtil.parseArgs({
    allowPositionals: true,
    options: {
      dark: { type: "boolean" },
      width: { type: "string", default: "1440" },
      height: { type: "string", default: "900" },
      page: { type: "string" },
      step: { type: "string" },
      whole: { type: "string" },
      press: { type: "string", multiple: true, default: [] },
    },
  });
  const [example, file] = positionals;
  if (example === undefined || file === undefined) throw new Error(usage);
  const query = new URLSearchParams({ example });
  if (values.page !== undefined) query.set("page", values.page);
  if (values.step !== undefined) query.set("step", values.step);
  if (values.whole !== undefined) query.set("whole", values.whole);
  if (values.dark) query.set("dark", "");

  await using server = Object.assign(
    await createServer({ configFile: NodePath.join(import.meta.dirname, "vite.config.ts") }),
    { [Symbol.asyncDispose]: () => server.close() },
  );
  await server.listen();
  const address = server.resolvedUrls?.local[0];
  if (address === undefined) throw new Error("The examples page did not start.");
  // On macOS the browser's own graphics process can stop answering, and then no picture is ever taken.
  await using browser = await chromium.launch({ args: ["--in-process-gpu"] });
  const page = await browser.newPage({
    viewport: { width: Number(values.width), height: Number(values.height) },
    deviceScaleFactor: 2,
  });
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  await page.goto(`${address}?${query}`, { waitUntil: "networkidle" });
  // Several presses are done one after the other.
  for (const name of values.press) await page.getByRole("button", { name }).first().click();
  await page.screenshot({ path: file });
  if (problems.length > 0) throw new Error(`The page has errors: ${problems.join(" ")}`);
  console.log(`Saved ${file}`);
}

await picture();
