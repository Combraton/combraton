// Every command that Run starts is read once before the bar is silent about it: on its card, or in the
// strip where the card cannot show it whole.
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { fakeTimers } from "../../test/render";
import { ends, isClear, largeLetters, linesOf } from "./clearSight";
import { aMoment, liveExample } from "./liveExample";

const toRead = page.getByRole("button", { name: /^\d+ commands? to read$/ });
const run = page.getByRole("button", { name: "Run", exact: true });
const inStrip = (start: string) =>
  [...document.querySelectorAll<HTMLElement>("li code")].find((one) =>
    one.textContent.startsWith(start),
  )!;
const onCard = (stepId: string) =>
  document.querySelector<HTMLElement>(`[data-command-line="${stepId}"]`)!;
const isRead = (line: HTMLElement) => ends(line).every((one) => isClear(one, line));

// Everything that scrolls goes back to its beginning.
function scrollAway() {
  for (const one of document.querySelectorAll("main *")) one.scrollTo(0, 0);
}

describe("a command on a card", () => {
  it.each([
    [1184, 650],
    [700, 420],
    [360, 800],
    [360, 640],
  ])("that is out of sight at %i x %i is named, and the button leads there", async (...size) => {
    await using _screen = await liveExample("draft").show({}, ...size);
    await expect.element(toRead).toHaveTextContent("1 command to read");
    const line = onCard("tests");
    expect(isRead(line)).toBe(false);
    await toRead.click();
    await expect.poll(() => isRead(line)).toBe(true);
    await expect.element(toRead).not.toBeInTheDocument();
    // Read once, it stays read.
    scrollAway();
    await expect.poll(() => isRead(line)).toBe(false);
    await userEvent.tab();
    expect(toRead.elements()).toHaveLength(0);
  });

  it("is read without a press when the person moves the drawing there", async () => {
    await using _screen = await liveExample("draft").show({}, 700, 420);
    await expect.element(toRead).toBeVisible();
    onCard("tests").scrollIntoView({ block: "center" });
    await expect.element(toRead).not.toBeInTheDocument();
  });

  it("is not read while the drawing is too small, and the button makes it larger", async () => {
    using _time = fakeTimers();
    await using _screen = await liveExample("draft").show({}, 1184, 650);
    const line = onCard("tests");
    const scale = () => line.getBoundingClientRect().width / line.offsetWidth;
    await page.getByRole("button", { name: /^Fit/ }).click();
    await expect.poll(scale).toBeLessThan(0.8);
    await expect.poll(() => isRead(line)).toBe(true);
    vi.advanceTimersByTime(1000);
    await expect.element(toRead).toBeVisible();
    await toRead.click();
    await expect.poll(scale).toBeGreaterThan(0.84);
    await expect.poll(() => isRead(line)).toBe(true);
    vi.advanceTimersByTime(1000);
    await expect.element(toRead).not.toBeInTheDocument();
  });

  it("is not read under the zoom buttons, and the button leads clear of them", async () => {
    using _time = fakeTimers();
    await using _screen = await liveExample("edit-one").show({}, 360, 700);
    const line = onCard("only");
    const zoom = page.getByRole("group", { name: "Zoom" }).element();
    const isUnder = () => {
      const [text, over] = [ends(line)[0], zoom.getBoundingClientRect()];
      const isBeside = text.right <= over.left || over.right <= text.left;
      return !isBeside && text.top < over.bottom && over.top < text.bottom;
    };
    const [text, over] = [ends(line)[0], zoom.getBoundingClientRect()];
    line.closest(".overflow-auto")!.scrollBy(text.right - over.right, text.top - over.top - 20);
    await expect.poll(isUnder).toBe(true);
    vi.advanceTimersByTime(1000);
    await expect.element(toRead).toBeVisible();
    await toRead.click();
    await expect.poll(isUnder).toBe(false);
    vi.advanceTimersByTime(1000);
    await expect.element(toRead).not.toBeInTheDocument();
  });

  it("does not count while the open panel covers it", async () => {
    // Nothing is looked at before the window is as small as it is meant to be.
    using _time = fakeTimers();
    await using _screen = await liveExample("edit-one").show({ stepId: "only" }, 700, 760);
    await page.viewport(700, 760);
    await expect.element(page.getByRole("button", { name: "Close" })).toBeVisible();
    vi.advanceTimersByTime(1000);
    await expect.element(toRead).toHaveTextContent("1 command to read");
    await page.getByRole("button", { name: "Close" }).click();
    await expect.element(page.getByRole("button", { name: "Close" })).not.toBeInTheDocument();
    vi.advanceTimersByTime(1000);
    await expect.element(toRead).not.toBeInTheDocument();
  });
});

describe("a command in the strip", () => {
  it("is clear of the soft edges after the press", async () => {
    await using _screen = await liveExample("edit-commands").show({}, 700, 420);
    await expect.element(toRead).toHaveTextContent("2 commands to read");
    await toRead.click();
    await expect.poll(() => isRead(inStrip("npm test -- notify"))).toBe(true);
    await expect.element(toRead).toHaveTextContent("1 command to read");
    await toRead.click();
    await expect.poll(() => isRead(onCard("all"))).toBe(true);
    await expect.element(toRead).not.toBeInTheDocument();
  });

  it("that is taller than its place is read from its first line to its last", async () => {
    using _letters = largeLetters();
    await using _screen = await liveExample("edit-commands").show({}, 360, 800);
    const line = inStrip("npm test -- notify");
    const [first, last] = [() => ends(line)[0], () => ends(line)[1]];
    await expect.element(toRead).toHaveTextContent("2 commands to read");
    await toRead.click();
    await expect.poll(() => isClear(first(), line)).toBe(true);
    expect(isClear(last(), line)).toBe(false);
    await expect.element(toRead).toHaveTextContent("2 commands to read");
    await toRead.click();
    await expect.poll(() => isClear(last(), line)).toBe(true);
    await expect.element(toRead).toHaveTextContent("1 command to read");
  });

  it("is shown line by line, also in its middle, before the button goes", async () => {
    const { watchWork } = callsOf("edit-one");
    const example = liveExample("edit-one", () => ({ watchWork }));
    await using _screen = await example.show({ stepId: "only" }, 700, 420);
    const field = page.getByRole("textbox", { name: "Command that must pass" });
    await field.fill(Array.from({ length: 20 }, (_, at) => `echo ${at + 1}`).join("\n"));
    await page.getByRole("button", { name: "Close" }).click();
    const seen = new Set<number>();
    const look = async () => {
      await aMoment();
      const text = inStrip("echo 1");
      for (const [at, line] of linesOf(text).entries()) if (isClear(line, text)) seen.add(at);
    };
    await expect.element(toRead).toBeVisible();
    await look();
    let presses = 0;
    for (; toRead.elements().length > 0 && presses < 12; presses += 1) {
      await toRead.click();
      await look();
    }
    expect(seen.size).toBe(linesOf(inStrip("echo 1")).length);
    // As many lines at once as there is room for.
    expect(presses).toBeLessThan(9);
    // The examples are one server for all tests of a file.
    onCard("only").closest("[data-step]")!.querySelector("button")!.click();
    await field.fill("npm test");
  });

  it("is not read behind an open window, only after that", async () => {
    await using _screen = await liveExample("edit-commands").show({}, 700, 420);
    await expect.element(toRead).toHaveTextContent("2 commands to read");
    const named = toRead.element();
    await page.getByRole("button", { name: "Save as template" }).click();
    await expect.element(page.getByRole("dialog")).toBeVisible();
    onCard("all").scrollIntoView({ block: "center" });
    await expect.poll(() => isRead(onCard("all"))).toBe(true);
    await aMoment();
    expect(named.textContent).toBe("2 commands to read");
    await userEvent.keyboard("{Escape}");
    await expect.element(toRead).toHaveTextContent("1 command to read");
  });

  it("is to be read again when its text is another one", async () => {
    const { watchWork } = callsOf("edit-blanks");
    const example = liveExample("edit-blanks", () => ({ watchWork }));
    await using _screen = await example.show({}, 700, 420);
    const answer = page.getByRole("textbox").nth(2);
    await answer.fill("npm test");
    await expect.element(toRead).toHaveTextContent("1 command to read");
    await toRead.click();
    await expect.element(toRead).not.toBeInTheDocument();
    await answer.fill("rm -rf reports");
    await expect.element(toRead).toHaveTextContent("1 command to read");
  });
});

describe("the button", () => {
  it("does not come up for a moment where the command is in sight", async () => {
    const said: string[] = [];
    const changes = new MutationObserver(() => {
      for (const one of toRead.elements()) said.push(one.textContent);
    });
    changes.observe(document.body, { childList: true, subtree: true });
    const { watchWork } = callsOf("edit-one");
    await using _screen = await liveExample("edit-one", () => ({ watchWork })).show({
      stepId: "only",
    });
    const field = page.getByRole("textbox", { name: "Command that must pass" });
    await userEvent.type(field, " -- owl");
    await expect.poll(() => onCard("only").textContent).toContain("owl");
    await page.getByRole("button", { name: "Close" }).click();
    changes.disconnect();
    expect(said).toEqual([]);
  });

  it.each(["edit-commands", "draft"])(
    "leaves Run whole in sight in %s, on a phone with large letters",
    async (name) => {
      using _letters = largeLetters();
      await using _screen = await liveExample(name).show({}, 360, 800);
      await expect.element(toRead).toBeVisible();
      for (const button of [run.element(), toRead.element()]) {
        await expect.poll(() => isClear(button.getBoundingClientRect(), button)).toBe(true);
      }
    },
  );

  it.each(["running", "question", "stopped", "done"])("is not there in %s", async (name) => {
    await using _screen = await liveExample(name).show({}, 700, 420);
    await expect.element(page.getByRole("button", { name: "Read the goal" })).toBeInTheDocument();
    expect(toRead.elements()).toHaveLength(0);
  });
});

describe("the keyboard", () => {
  it.each([
    ["edit-broken", 700, 420, "100%"],
    ["failed", 360, 900, "200%"],
    ["edit-broken", 360, 800, "200%"],
  ] as const)(
    "is never under a soft edge in %s at %i x %i, letters %s",
    async (name, width, height, letters) => {
      using _letters = largeLetters(letters);
      await using _screen = await liveExample(name).show({}, width, height);
      await expect.element(page.getByRole("button", { name: "Read the goal" })).toBeInTheDocument();
      // Said by its name, so that a failure says which one. A place that scrolls has its own edges.
      const hidden = () => {
        const at = document.activeElement!;
        const isOther = at.closest("[data-covers]") === null || at.matches(".overflow-auto, pre");
        if (isOther || isClear(at.getBoundingClientRect(), at)) return "";
        return at.getAttribute("aria-label") ?? at.textContent;
      };
      for (const keys of ["{Tab}", "{Shift>}{Tab}{/Shift}"]) {
        for (let step = 0; step < 12; step += 1) {
          await userEvent.keyboard(keys);
          await expect.poll(hidden).toBe("");
        }
      }
    },
  );
});
