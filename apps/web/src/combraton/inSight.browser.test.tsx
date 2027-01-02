// What a small window hides of the Plan and the bar: a command that will run is never hidden without
// a word, and where there is more to scroll one can see it.
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { ends, isClear } from "./clearSight";
import { aMoment, liveExample } from "./liveExample";

const windows = [
  { width: 1184, height: 760 },
  { width: 700, height: 420 },
  { width: 360, height: 800 },
];
const command = "npm test && cp -R reports ../elsewhere";
const longer = `${command} && rm -rf reports && git push --force origin HEAD`;

const isRead = (text: Element | null) =>
  text !== null && ends(text).every((one) => isClear(one, text));
const inPlan = () => document.querySelector("aside li code");

const plan = page.getByRole("complementary", { name: "The whole workflow" });
const answerTo = (question: string) => plan.getByRole("textbox", { name: question });

// The drawing asks for its command in the Plan, and there it stands below the answers.
async function withCommand(text: string, width: number, height: number) {
  const { watchWork } = callsOf("edit-blanks");
  const example = liveExample("edit-blanks", () => ({ watchWork }));
  const screen = await example.show({ whole: "plan" }, width, height);
  await answerTo("What should be built?").fill("Add the owl");
  await answerTo("Which command proves that it works?").fill(text);
  return screen;
}

describe("a command that will run", () => {
  it.each(windows)("is named at $width x $height, and one press shows it whole", async (size) => {
    await using _screen = await withCommand(longer, size.width, size.height);
    // Beside Run: in the bar, or in the line under the Plan where that lies over the bar.
    const under = page.getByRole("region", { name: "This drawing" });
    const place = size.width >= 960 ? page : under;
    const toRead = place.getByRole("button", { name: "1 command to read" });
    await expect.element(toRead).toBeVisible();
    expect(inPlan()).toBeNull();
    await toRead.click();
    await expect.poll(() => isRead(inPlan())).toBe(true);
    expect(inPlan()?.textContent).toBe(longer);
    await expect.poll(() => document.activeElement).toBe(inPlan());
    await expect.element(toRead).not.toBeInTheDocument();
  });

  it("is not named where its card shows all of it in clear sight", async () => {
    await using _screen = await withCommand(command, 1184, 760);
    const onCard = () => document.querySelector("[data-command-line]");
    await expect.poll(() => onCard()?.textContent).toBe(command);
    await aMoment();
    await aMoment();
    expect(isRead(onCard())).toBe(true);
    expect(page.getByRole("button", { name: /to read$/ }).elements()).toHaveLength(0);
    await expect.element(page.getByRole("button", { name: "Run", exact: true })).toBeEnabled();
  });
});

// The soft edges that stand there now, by where they are.
const edges = (side: "above" | "below") =>
  document.querySelectorAll(`[data-covers] [data-more="${side}"]`).length;

describe("where there is more to scroll", () => {
  it("shows a soft edge at the side where it goes on", async () => {
    await using _screen = await liveExample("edit-four").show({}, 360, 500);
    // It comes a moment later, and the bar has more to scroll with it.
    await expect.element(page.getByRole("button", { name: /to read$/ })).toBeInTheDocument();
    await expect.poll(() => edges("below")).toBeGreaterThan(0);
    for (const one of document.querySelectorAll("[data-covers] *")) one.scrollTop = 0;
    await expect.poll(() => edges("above")).toBe(0);
    for (const one of document.querySelectorAll("[data-covers] *")) one.scrollTop = 99_999;
    await expect.poll(() => edges("above")).toBeGreaterThan(0);
    await expect.poll(() => edges("below")).toBe(0);
  });

  it("shows none where everything fits", async () => {
    await using _screen = await liveExample("running").show();
    await expect.element(page.getByRole("button", { name: "Stop", exact: true })).toBeVisible();
    await expect.poll(() => edges("above") + edges("below")).toBe(0);
  });
});
