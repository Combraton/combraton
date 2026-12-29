// Two paths of one piece of work on one drawing, in a real browser, as a person uses it.
import { CallsContext, HostContext, plainDrawing, type WorkPlace } from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { WorkPage } from "@combraton/web/work-page";
import { useState } from "react";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { aMoment, liveExample, rememberPanel } from "./liveExample";

const cards = () => [...document.querySelectorAll<HTMLElement>("[data-step]")];
const keys = () => cards().map(({ dataset }) => dataset.step);
const card = (key: string) => document.querySelector<HTMLElement>(`[data-step="${key}"]`)!;
const button = (key: string) => card(key).querySelector("button")!;
// The card shows what the check said. The result of the step is in its label and in its panel.
const result = () => button("build").ariaLabel;
const focused = () => document.activeElement?.closest<HTMLElement>("[data-step]")?.dataset.step;
const panel = () => document.querySelector("aside")?.textContent ?? "";

// Beside the whole workflow there is room for one path. Without it both stand there by themselves.
const hiddenPanel = () => rememberPanel("hidden");

const shared = ["read", "errors", "plan", "window"];
const own = (path: string) => ["build", "review", "tests"].map((id) => `${path}:${id}`);

// The address of the app changes a moment after a button was pressed.
function Slowly({ name }: { readonly name: string }) {
  const [place, setPlace] = useState(plainDrawing);
  const [host] = useState(() => ({
    ...fakeHost(() => undefined),
    openWork: (_workId: string, next: Partial<WorkPlace> = {}) =>
      void setTimeout(() => setPlace({ ...plainDrawing, ...next }), 60),
  }));
  return (
    <HostContext value={host}>
      <CallsContext value={callsOf(name)}>
        <div className="flex h-[900px] w-[1152px] flex-col">
          <button type="button" onClick={() => setPlace(plainDrawing)}>
            Way back
          </button>
          <WorkPage workId={name} place={place} />
        </div>
      </CallsContext>
    </HostContext>
  );
}

describe("two paths on one drawing", () => {
  it("opens on both, with every shared step once and the path said with each card", async () => {
    using _panel = hiddenPanel();
    await using screen = await liveExample("two-paths").show();
    await expect
      .element(screen.getByRole("button", { name: "Both", exact: true }))
      .toHaveAttribute("aria-pressed", "true");
    expect(keys().toSorted()).toEqual([...shared, ...own("first"), ...own("second")].toSorted());
    expect(button("plan").ariaLabel).toMatch(/^Both paths\. Plan the retry rules\. /);
    expect(button("first:build").ariaLabel).toMatch(/^First path\. Build the retry queue\. /);
    expect(button("second:build").ariaLabel).toMatch(/^New path\. Build the retry queue\. /);
    await expect.element(screen.getByText(/Your note: “No new table\./)).toBeVisible();
  });

  it("opens the step of the path that was clicked, and stays on both", async () => {
    using _panel = hiddenPanel();
    await using screen = await liveExample("two-paths").show();
    await expect.poll(() => cards().length).toBe(10);
    button("first:build").click();
    await expect.poll(panel).toContain("First path");
    expect(panel()).toContain("Added a retry queue, a table and 6 tests.");
    button("second:build").click();
    await expect.poll(panel).toContain("New path");
    expect(panel()).toContain("Added two columns to parcels and 4 tests.");
    expect(button("second:build").ariaExpanded).toBe("true");
    expect(button("first:build").ariaExpanded).toBe("false");
    button("plan").click();
    await expect.poll(panel).toContain("Both paths");
    await screen.getByRole("button", { name: "Show the drawing" }).click();
    await expect.poll(panel).toBe("");
    expect(cards()).toHaveLength(10);
  });

  it("opens on the new path beside the whole workflow, where both have no room", async () => {
    await using screen = await liveExample("two-paths").show();
    await expect.poll(keys).toEqual([...shared, "build", "review", "tests"]);
    expect(result()).toContain("Added two columns");
    await screen.getByRole("button", { name: "Both", exact: true }).click();
    await expect.poll(() => cards().length).toBe(10);
  });

  it("shows one path alone when the person chooses it, and both again", async () => {
    using _panel = hiddenPanel();
    await using screen = await liveExample("two-paths").show();
    const choose = (name: string) => screen.getByRole("button", { name, exact: true }).click();
    await choose("First path");
    await expect.poll(keys).toEqual([...shared, "build", "review", "tests"]);
    expect(result()).toContain("Added a retry queue");
    await choose("New path");
    await expect.poll(result).toContain("Added two columns");
    await choose("Both");
    await expect.poll(() => cards().length).toBe(10);
  });

  it("shows the chosen path also when the address changes a moment later, and both on the way back", async () => {
    using _panel = hiddenPanel();
    const name = "two-paths";
    await using screen = await render(<Slowly name={name} />);
    await screen.getByRole("button", { name: "First path", exact: true }).click();
    await expect.poll(keys).toEqual([...shared, "build", "review", "tests"]);
    await expect.poll(result).toContain("Added a retry queue");
    await aMoment();
    expect(cards()).toHaveLength(7);
    await screen.getByRole("button", { name: "Way back" }).click();
    await expect.poll(() => cards().length).toBe(10);
  });

  it("opens on the new path where both have no room, and can show both there too", async () => {
    await using screen = await liveExample("two-paths").show({}, 360);
    const both = screen.getByRole("button", { name: "Both", exact: true });
    await expect.element(both).toHaveAttribute("aria-pressed", "false");
    expect(result()).toContain("Added two columns");
    await both.click();
    await expect.poll(() => cards().length).toBe(10);
  });

  it("goes from card to card with the arrow keys as they are seen", async () => {
    using _panel = hiddenPanel();
    await using _screen = await liveExample("two-paths").show();
    await expect.poll(() => cards().length).toBe(10);
    button("window").focus();
    const steps = [
      ["{ArrowDown}", "first:build"],
      ["{ArrowRight}", "second:build"],
      ["{ArrowDown}", "second:review"],
      ["{ArrowDown}", "second:tests"],
      ["{ArrowLeft}", "first:tests"],
      ["{ArrowUp}", "first:review"],
      ["{Home}", "read"],
    ] as const;
    for (const [key, at] of steps) {
      await userEvent.keyboard(key);
      expect(focused()).toBe(at);
    }
  });
});

describe("a path that needs the person", () => {
  it("shows the whole command and the answers on its card, and answers for that path", async () => {
    using _panel = hiddenPanel();
    const live = liveExample("paths-permission");
    await using screen = await live.show();
    const command = "npm install pg-boss --save-exact --workspace packages/notifications";
    await expect.element(screen.getByText(command)).toBeVisible();
    const { left, right } = card("second:build").getBoundingClientRect();
    for (const one of card("second:build").querySelectorAll("button")) {
      expect(one.getBoundingClientRect().left).toBeGreaterThanOrEqual(left);
      expect(one.getBoundingClientRect().right).toBeLessThanOrEqual(right);
    }
    await screen.getByRole("button", { name: "Allow once" }).click();
    await expect.poll(() => live.sent).toHaveLength(1);
    expect(live.sent[0]).toMatchObject({
      call: "answer",
      input: { runId: "paths-permission-run-2", requestId: "second-permission" },
    });
  });

  it("keeps a long answer inside its card", async () => {
    using _panel = hiddenPanel();
    await using screen = await liveExample("paths-question").show();
    const long = screen.getByRole("button", { name: /keep only what was planned/ });
    await expect.element(long).toBeVisible();
    const [one, all] = [long.element(), card("second:window")].map((place) =>
      place.getBoundingClientRect(),
    );
    expect(one!.right).toBeLessThanOrEqual(all!.right);
    expect(one!.bottom).toBeLessThanOrEqual(all!.bottom);
  });

  it("stays where it is while a note is written on a card, and sends it for that path", async () => {
    using _panel = hiddenPanel();
    const live = liveExample("paths-question");
    await using screen = await live.show();
    await screen.getByRole("button", { name: "Send it back with a note" }).click();
    const field = screen.getByRole("textbox");
    await field.click();
    const top = () => card("read").getBoundingClientRect().top;
    const before = top();
    await field.fill("Ask the shop first.");
    await aMoment();
    expect(Math.abs(top() - before)).toBeLessThan(2);
    await screen.getByRole("button", { name: "Send back" }).click();
    await expect.poll(() => live.sent).toHaveLength(1);
    expect(live.sent[0]).toMatchObject({
      input: {
        runId: "paths-question-run-2",
        answer: { kind: "sendBack", note: "Ask the shop first." },
      },
    });
  });

  it("offers what can be done for each path that still goes on", async () => {
    using _panel = hiddenPanel();
    const live = liveExample("paths-both-work");
    await using screen = await live.show();
    const first = screen.getByRole("region", { name: "First path" });
    await first.getByRole("button", { name: "Stop" }).click();
    await expect
      .poll(() => live.sent)
      .toEqual([{ call: "stopStep", input: { runId: "paths-both-work-run-1", stepId: "build" } }]);
    await expect.element(screen.getByRole("region", { name: "New path" })).toBeVisible();
  });

  it("has two cards for a step as soon as one path does it again", async () => {
    using _panel = hiddenPanel();
    const live = liveExample("paths-review-again");
    await using _screen = await live.show();
    await expect.poll(keys).toContain("build");
    live.change((run) =>
      run.path === "first"
        ? run
        : {
            ...run,
            steps: run.steps.map((one) =>
              one.stepId === "build" ? { ...one, state: "working", reused: false } : one,
            ),
          },
    );
    await expect.poll(keys).toContain("second:build");
    expect(keys()).toContain("first:build");
    expect(keys()).not.toContain("build");
  });
});

describe("what changed", () => {
  const list = () => document.querySelector<HTMLElement>("section[aria-label='What changed']");

  it("stands beside the drawing of one path, and opens the step it speaks of", async () => {
    using _panel = hiddenPanel();
    await using screen = await liveExample("done").show();
    await expect.poll(list).not.toBeNull();
    const right = list()!.getBoundingClientRect().right;
    await expect
      .poll(() => Math.min(...cards().map((one) => one.getBoundingClientRect().left)))
      .toBeGreaterThan(right);
    await screen.getByRole("button", { name: /^You chose 6 hours/ }).click();
    await expect.poll(panel).toContain("How long to try");
    expect(list()).toBeNull();
    expect(focused()).toBe("window");
    await userEvent.keyboard("{Escape}");
    await expect.poll(list).not.toBeNull();
  });

  it("keeps a long name without spaces inside its entry", async () => {
    using _panel = hiddenPanel();
    const name = "R".repeat(60);
    const live = liveExample("done");
    live.change((run) => ({
      ...run,
      workflow: {
        ...run.workflow,
        steps: run.workflow.steps.map((one) => (one.id === "read" ? { ...one, name } : one)),
      },
    }));
    await using _screen = await live.show();
    const entry = () => [...(list()?.querySelectorAll("li") ?? [])].at(-1);
    await expect.poll(() => entry()?.textContent).toContain(name);
    expect(entry()!.scrollWidth).toBeLessThanOrEqual(entry()!.clientWidth);
  });

  it("is not there on a narrower ground, before a run, or beside two paths", async () => {
    using _panel = hiddenPanel();
    for (const [name, width] of [
      ["done", 990],
      ["draft", 1152],
      ["two-paths", 1152],
    ] as const) {
      await using _screen = await liveExample(name).show({}, width);
      await expect.poll(() => cards().length).toBeGreaterThan(0);
      expect(list()).toBeNull();
    }
  });
});
