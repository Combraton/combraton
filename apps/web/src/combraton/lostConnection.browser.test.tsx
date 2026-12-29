// A page without its connection says what it saw last, and offers nothing that cannot be sent.
import { connectionLost } from "@combraton/web";
import { describe, expect, it, vi } from "vite-plus/test";

import { liveExample } from "./liveExample";

const clock = "\\d{2}:\\d{2}";

/** An example whose connection is lost and comes back when the test says so. */
function losing(name: string) {
  const watches: { lose: () => void; back: () => void }[] = [];
  let isSilent = false;
  const live = liveExample(name, (base) => ({
    watchWork: (input, onUpdate, onProblem) => {
      const back = () => base.watchWork(input, onUpdate, onProblem);
      watches.push({ lose: () => onProblem(connectionLost()), back });
      return isSilent ? () => undefined : back();
    },
  }));
  return {
    ...live,
    lose: () => watches.at(-1)?.lose(),
    back: () => watches.at(-1)?.back(),
    /** From now on the server sends nothing when it is asked again. */
    goSilent: () => {
      isSilent = true;
    },
    watched: () => watches.length,
  };
}

describe("a page that lost its connection", () => {
  it("says when, and that a run may have gone on", async () => {
    const live = losing("running");
    await using screen = await live.show({}, 1440);
    await expect.element(screen.getByRole("complementary")).toBeVisible();
    live.lose();
    const note = screen.getByRole("alert");
    await expect
      .element(note)
      .toMatchTextContent(
        new RegExp(
          `^This page lost its connection at ${clock}\\. What you see is from then\\. The run may have gone on\\. The page tries again by itself\\.`,
        ),
      );
    live.back();
    await expect.element(note).not.toBeInTheDocument();
  });

  it("shows what it saw last on the card, in the panel and in the bar, and Stop is grey", async () => {
    const live = losing("running");
    await using screen = await live.show({}, 1440);
    const stop = screen.getByRole("button", { name: "Stop", exact: true });
    await expect.element(stop).toBeEnabled();
    live.lose();
    await expect.element(stop).toBeDisabled();
    await expect.element(screen.getByText("Not connected", { exact: true })).toBeVisible();
    await expect.element(screen.getByText(/^Last seen: /)).toBeVisible();
    const panel = screen.getByRole("complementary");
    await expect.element(panel.getByText(new RegExp(`^Last seen at ${clock}$`))).toBeVisible();
    const card = document.querySelector("[data-step='read']");
    expect(card?.textContent).toMatch(new RegExp(`Last seen at work, ${clock}`));
    // Its edge has no longer the colour of a step at work.
    expect(document.querySelectorAll("[data-loud='working']")).toHaveLength(0);
    // Nobody knows whether it is done, so in the head it is no ring.
    const first = document.querySelector("aside [data-dots] > *");
    if (first === null) throw new Error("The head has no dots.");
    expect(getComputedStyle(first).borderTopWidth).toBe("0px");
    live.back();
    await expect.element(stop).toBeEnabled();
    await expect
      .element(screen.getByText("Not connected", { exact: true }))
      .not.toBeInTheDocument();
  });

  it("does not run a draft, and says why", async () => {
    const live = losing("draft");
    await using screen = await live.show({}, 1440);
    const run = screen.getByRole("button", { name: "Run", exact: true });
    await expect.element(run).toBeEnabled();
    live.lose();
    await expect.element(run).toBeDisabled();
    await expect
      .element(screen.getByText("Run is off until this page is connected again."))
      .toBeVisible();
    await expect.element(screen.getByRole("alert")).not.toMatchTextContent(/The run/);
  });

  it("asks again at once with “Try now”, and does not call old news newer", async () => {
    using clockNow = vi.spyOn(Date, "now");
    const at = (hour: number, minute: number) =>
      void clockNow.mockReturnValue(new Date(2026, 11, 29, hour, minute).getTime());
    at(10, 42);
    const live = losing("running");
    await using screen = await live.show({}, 1440);
    await expect.element(screen.getByRole("complementary")).toBeVisible();
    live.lose();
    await expect.element(screen.getByRole("alert")).toMatchTextContent(/at 10:42\./);
    at(10, 50);
    const before = live.watched();
    live.goSilent();
    await screen.getByRole("button", { name: "Try now" }).click();
    await expect.poll(live.watched).toBe(before + 1);
    live.lose();
    await expect.element(screen.getByRole("alert")).toMatchTextContent(/at 10:42\./);
  });

  it("names the day once that is not today, in every place", async () => {
    using clockNow = vi.spyOn(Date, "now");
    const at = (day: number, hour: number) =>
      void clockNow.mockReturnValue(new Date(2026, 11, day, hour, 10).getTime());
    at(28, 23);
    const live = losing("running");
    await using screen = await live.show({}, 1440);
    const panel = screen.getByRole("complementary");
    await expect.element(panel).toBeVisible();
    live.lose();
    await expect.element(panel.getByText("Last seen at 23:10", { exact: true })).toBeVisible();
    at(29, 9);
    await expect
      .element(panel.getByText("Last seen at 23:10 yesterday", { exact: true }))
      .toBeVisible();
    const card = document.querySelector("[data-step='read']");
    expect(card?.textContent).toContain("Last seen at work, 23:10 yesterday");
    at(31, 9);
    await expect
      .element(screen.getByRole("alert"))
      .toMatchTextContent(/^This page lost its connection at 23:10 on 28 Dec\. /);
  });
});
