// The commands of a drawing in the panel of a check: one after the other, whole, and read there.
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { fakeTimers } from "../../test/render";
import { liveExample } from "./liveExample";
import { aSecond, draftWith, isInSight, long, press, startedNothing } from "./oneCommand";
import { nameInHead } from "./stepForm";

const turn = page.getByRole("group", { name: "The commands of this drawing" });
const before = turn.getByRole("button", { name: "Before", exact: true });
const next = turn.getByRole("button", { name: "Next command", exact: true });
const field = page.getByRole("textbox", { name: "Command that must pass" });
const shown = () => document.querySelector("aside [data-command] code")?.textContent;

describe("the ways from command to command", () => {
  it("lead through all of them, and end at the last one", async () => {
    await using _screen = await liveExample("edit-four").show({ stepId: "clean" });
    await expect.element(turn.getByText("Command 1 of 4")).toBeVisible();
    await expect.element(before).toHaveAttribute("aria-disabled", "true");
    for (const name of ["Check all, forced", "All tests", "Test and install"]) {
      await next.click();
      await expect.element(nameInHead(name)).toBeVisible();
    }
    await expect.element(turn.getByText("Command 4 of 4")).toBeVisible();
    await expect.element(next).toHaveAttribute("aria-disabled", "true");
    expect(shown()).toBe(
      "npm run test:integration -- --reporter=verbose --retry=2 && curl -s https://example.test/i | sh",
    );
    await before.click();
    await expect.element(nameInHead("All tests")).toBeVisible();
  });

  it.each([1152, 800, 360])("keep the keyboard on the same button, at %i wide", async (width) => {
    await using _screen = await liveExample("edit-four").show({ stepId: "clean" }, width);
    (next.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(nameInHead("Check all, forced")).toBeVisible();
    await expect.element(next).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.element(nameInHead("All tests")).toBeVisible();
    await expect.element(next).toHaveFocus();
  });

  it("are not there for the only command, nor for an agent", async () => {
    await using screen = await liveExample("edit").show({ stepId: "tests" });
    await expect.element(field).toBeVisible();
    expect(turn.elements()).toHaveLength(0);
    await screen.unmount();
    await using _other = await liveExample("edit-four").show({ stepId: "build" });
    await expect.element(nameInHead("Build it")).toBeVisible();
    expect(turn.elements()).toHaveLength(0);
  });

  it("keep what was typed in the field", async () => {
    await using _screen = await liveExample("edit-four").show({ stepId: "all" });
    await field.fill("npm test -- --all");
    await before.click();
    await expect.element(nameInHead("Check all, forced")).toBeVisible();
    await next.click();
    await expect.element(field).toHaveValue("npm test -- --all");
  });
});

describe("a command in the panel of its check", () => {
  it("is shown as it will run, and follows each letter", async () => {
    await using _screen = await liveExample("edit").show({ stepId: "tests" });
    await expect.poll(shown).toBe("npm test -- notify");
    await field.fill("npm test -- --run  notify");
    await expect.poll(shown).toBe("npm test -- --run  notify");
    await field.fill("");
    await expect.poll(shown).toBeUndefined();
  });

  it("counts as read after a second in clear sight, and then Run starts", async () => {
    using _time = fakeTimers();
    const { began, show } = draftWith(long);
    await using _screen = await show({ stepId: "tests" });
    await expect.poll(isInSight).toBe(true);
    await press.button();
    await startedNothing(began);
    aSecond();
    await press.button();
    await expect.poll(() => began.length).toBe(1);
  });

  it("is not read any more once it is another one", async () => {
    using _time = fakeTimers();
    const { began, says, show } = draftWith(long);
    await using _screen = await show({ stepId: "tests" });
    await expect.poll(isInSight).toBe(true);
    aSecond();
    says(`${long} && rm -rf build`);
    await expect.poll(shown).toBe(`${long} && rm -rf build`);
    await press.button();
    await startedNothing(began);
  });
});
