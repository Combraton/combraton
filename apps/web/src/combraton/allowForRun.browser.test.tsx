// The third answer to a permission: exactly this command, for the rest of the run.
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import type { Screen } from "../../test/render";
import { aMoment, liveExample } from "./liveExample";

const three = ["1Allow once", "2Don't allow", "3Allow for this run"];
const labelsIn = (place: Element) =>
  [...place.querySelectorAll("[data-answer]")].map((one) => one.textContent);
const holder = () => document.activeElement?.getAttribute("data-request");
const about = { runId: "permission-run-1", requestId: "request-2" };
const answered = (kind: string) => ({ call: "answer", input: { ...about, answer: { kind } } });

describe("a permission for a command that is known as a whole", () => {
  it("has the answer for the run in the list, at the number 3", async () => {
    const live = liveExample("permission");
    await using screen = await live.show({ page: "needsYou" });
    await expect.poll(holder).toBe("request-2");
    const list = screen.getByRole("complementary");
    expect(labelsIn(list.element().querySelector(`[data-request="request-2"]`)!)).toEqual(three);
    await userEvent.keyboard("3");
    await expect.poll(() => live.sent).toEqual([answered("allowForRun")]);
  });

  it.each([
    ["1", "allow"],
    ["2", "refuse"],
    ["3", "allowForRun"],
  ])("has it in the panel of the step too, where %s sends %s", async (key, kind) => {
    const live = liveExample("permission");
    await using screen = await live.show({ stepId: "build" });
    const panel = screen.getByRole("complementary");
    await expect.element(panel.getByRole("button", { name: "Allow for this run" })).toBeVisible();
    await expect.element(panel.getByText("in the folder of the run")).toBeVisible();
    await expect
      .element(panel.getByText(/any agent of this run may run exactly this command/))
      .toBeVisible();
    expect(labelsIn(panel.element())).toEqual(three);
    (panel.getByRole("button", { name: "Don't allow" }).element() as HTMLElement).focus();
    await userEvent.keyboard(key);
    await expect.poll(() => live.sent).toEqual([answered(kind)]);
  });

  it("has only the first two on the card, and 3 does nothing there", async () => {
    const live = liveExample("permission");
    await using screen = await live.show();
    const card = screen.getByRole("button", { name: /^Build the retry queue\./ });
    await expect.element(screen.getByRole("button", { name: "Allow once" })).toBeVisible();
    expect(labelsIn(document.body)).toEqual(three.slice(0, 2));
    (card.element() as HTMLElement).focus();
    await userEvent.keyboard("3");
    await aMoment();
    expect(live.sent).toEqual([]);
    await userEvent.keyboard("2");
    await expect.poll(() => live.sent).toEqual([answered("refuse")]);
  });

  it("says what else it may do then, above the buttons, and only offers the first two", async () => {
    await using screen = await liveExample("permission-for-more").show({ stepId: "build" });
    const panel = screen.getByRole("complementary");
    await expect.element(panel.getByText("If you allow this, the agent may also:")).toBeVisible();
    await expect.element(panel.getByText("use the network")).toBeVisible();
    const last = panel.getByText("change /Users/you/.npm").element().getBoundingClientRect();
    const first = panel.getByRole("button", { name: "Allow once" }).element();
    expect(last.bottom).toBeLessThan(first.getBoundingClientRect().top);
    expect(labelsIn(panel.element())).toEqual(three.slice(0, 2));
  });

  it("does not have it when the app cannot see all of what is asked", async () => {
    const live = liveExample("permission");
    live.change((run) => ({
      ...run,
      requests: run.requests.map((one) =>
        one.kind === "permission" ? { ...one, canAllowForRun: false } : one,
      ),
    }));
    await using screen = await live.show({ stepId: "build" });
    const panel = screen.getByRole("complementary");
    await expect.element(panel.getByRole("button", { name: "Allow once" })).toBeVisible();
    expect(labelsIn(panel.element())).toEqual(three.slice(0, 2));
    (panel.getByRole("button", { name: "Allow once" }).element() as HTMLElement).focus();
    await userEvent.keyboard("3");
    await aMoment();
    expect(live.sent).toEqual([]);
  });
});

const because =
  "Allowed by itself, because you allowed this command for this run: npm run db:migrate";
const sentence = `${because} in the folder of the run (2 times)`;
const inPart = `${because} in packages/notify`;
const back = (where: string) => `Take back: npm run db:migrate in ${where}`;

describe("a command that was allowed for the run", () => {
  it("is named in the panel with each yes of the app, and can be taken back", async () => {
    const live = liveExample("allowed-for-run");
    await using screen = await live.show({ stepId: "build" });
    const panel = screen.getByRole("complementary");
    await expect.element(panel.getByRole("listitem").filter({ hasText: sentence })).toBeVisible();
    const allowed = panel.getByRole("region", { name: "Allowed for this run" });
    await expect.element(allowed.getByText("in packages/notify")).toBeVisible();
    await allowed.getByRole("button", { name: back("the folder of the run") }).click();
    const input = { runId: "allowed-for-run-run-1", requestId: "request-2" };
    await expect.poll(() => live.sent).toEqual([{ call: "takeBackPermission", input }]);
    live.change(({ allowedForRun: _, ...run }) => run);
    await expect.element(allowed).not.toBeInTheDocument();
    // What happened stays.
    await expect.element(panel.getByRole("listitem").filter({ hasText: sentence })).toBeVisible();
  });

  it("keeps the keyboard in the panel when each is taken back, so that Escape closes it", async () => {
    const live = liveExample("allowed-for-run");
    await using screen = await live.show({ stepId: "build" });
    const panel = screen.getByRole("complementary");
    const button = (where: string) => panel.getByRole("button", { name: back(where) });
    const inPanel = () => panel.element().contains(document.activeElement);
    await expect.element(button("packages/notify")).toBeVisible();
    (button("the folder of the run").element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    live.change((run) => ({ ...run, allowedForRun: run.allowedForRun?.slice(1) ?? [] }));
    await expect.element(button("the folder of the run")).not.toBeInTheDocument();
    await expect.poll(inPanel).toBe(true);
    await userEvent.keyboard("{Tab}");
    await expect.element(button("packages/notify")).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    live.change(({ allowedForRun: _, ...run }) => run);
    await expect.element(button("packages/notify")).not.toBeInTheDocument();
    await expect.poll(inPanel).toBe(true);
    await userEvent.keyboard("{Escape}");
    await expect.element(panel).not.toBeInTheDocument();
  });

  const seesBoth = async (screen: Screen) => {
    for (const words of [sentence, inPart]) {
      const line = screen.getByRole("listitem").filter({ hasText: words }).last();
      await expect.element(line).toBeVisible();
    }
  };

  it("is named in the receipt by its folder", async () => {
    await using screen = await liveExample("allowed-for-run").show({ page: "receipt" });
    await seesBoth(screen);
  });

  it("is in the log of all steps once for each yes, and beside the times", async () => {
    await using screen = await liveExample("allowed-for-run").show({ page: "steps" });
    const log = screen.getByRole("region", { name: "Log" });
    const yes = log.getByText(
      /^Allowed by itself, .* npm run db:migrate in the folder of the run$/,
    );
    await expect.poll(() => yes.elements().length).toBe(2);
    await expect.element(log.getByText(inPart)).toBeVisible();
    await screen.getByRole("button", { name: "Times" }).click();
    await seesBoth(screen);
  });
});
