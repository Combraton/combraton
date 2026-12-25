// The tab "Given" with the keyboard, on a phone and with large text, in a real browser.
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { branch, briefField, button, finished, openGiven, rewrite, theBrief } from "./givenPage";
import { places } from "./unsavedPlaces";

const focused = () => document.activeElement?.closest<HTMLElement>("[data-step]")?.dataset.step;

it("keeps the keyboard in the card after “Undo”", async () => {
  await using screen = await finished().show({ stepId: "build" });
  await rewrite(screen, "Build it on the parcel.");
  await button(screen, `Undo the change: ${theBrief}`).click();
  await expect.element(briefField(screen)).toHaveFocus();
  await briefField(screen).fill("Build it on the parcel.");
  await button(screen, `Done: ${theBrief}`).click();
  await button(screen, `Undo the change: ${theBrief}`).click();
  await expect.element(button(screen, `Edit: ${theBrief}`)).toHaveFocus();
  expect(places()).toEqual([]);
});

it("goes to the new card of the step once its path has started", async () => {
  {
    const live = finished();
    await using screen = await live.show({ stepId: "build" });
    await openGiven(screen);
    await button(screen, branch).click();
    const dialog = screen.getByRole("dialog", { name: "Branch from here" });
    await dialog.getByRole("button", { name: "Start the new path" }).click();
    await expect.element(dialog).not.toBeInTheDocument();
    live.begin();
    await expect.poll(focused).toBe("second:build");
  }
  const live = finished();
  await using screen = await live.show({ stepId: "build" });
  await button(screen, "Redo this step").click();
  const form = screen.getByRole("form", { name: "Redo this step" });
  await button(form, "Redo this step").click();
  live.begin();
  await expect.poll(focused).toBe("second:build");
});

it("cuts no button off at 360 wide with text of twice the size", async () => {
  const root = document.documentElement;
  using _ = { [Symbol.dispose]: () => void (root.style.fontSize = "") };
  root.style.fontSize = "200%";
  await using screen = await finished().show({ stepId: "build" }, 360);
  await page.viewport(360, 900);
  await rewrite(screen, "Build it on the parcel.");
  const outside = () =>
    [...document.querySelectorAll("aside li")].flatMap((card) => {
      const { left, right } = card.getBoundingClientRect();
      return [...card.querySelectorAll("button")]
        .filter((one) => {
          const box = one.getBoundingClientRect();
          return box.right > Math.min(right, window.innerWidth) || box.left < left;
        })
        .map((one) => one.ariaLabel);
    });
  await expect.element(button(screen, `Undo the change: ${theBrief}`)).toBeInTheDocument();
  expect(outside()).toEqual([]);
  await button(screen, `Undo the change: ${theBrief}`).click();
  expect(places()).toEqual([]);
});
