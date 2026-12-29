// Starting and changing a drawing in a real browser, on the examples of @combraton/web.
import "../index.css";

import type { Workflow } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";
import { CallsContext, HostContext } from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { ProjectScreen } from "@combraton/web/project-screen";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { liveExample, openPlan } from "./liveExample";
import { pressInMenu } from "./stepForm";

// An example whose server keeps what it is sent, so that the drawing on screen changes.
const changing = (name: string) => {
  const { watchWork } = callsOf(name);
  return liveExample(name, () => ({ watchWork }));
};

// Another window of the same server: it saves on what the server has by then.
function otherWindow(workId: string) {
  const calls = callsOf(workId);
  let now: WorkView | null = null;
  calls.watchWork(
    { workId },
    (update) => {
      if (update.type === "whole") now = update.work;
    },
    () => undefined,
  );
  const drawn = () => {
    const work = now as WorkView | null;
    if (!work?.workflow) throw new Error(`There is no drawing "${workId}".`);
    return { workflow: work.workflow, values: work.values, version: work.version };
  };
  return {
    saves: async (change: (workflow: Workflow) => Workflow) => {
      const { workflow, values, version } = drawn();
      await calls.changeWorkflow({
        workId,
        basedOn: version,
        workflow: change(workflow),
        values,
      });
    },
    brief: (stepId: string) => {
      const step = drawn().workflow.steps.find(({ id }) => id === stepId);
      return step?.kind === "agent" ? step.brief : undefined;
    },
    summary: () => drawn().workflow.summary,
  };
}

describe("starting and changing a drawing", () => {
  it("starts a template from its page with the answers typed in", async () => {
    await page.viewport(1440, 900);
    const sent: unknown[] = [];
    const opened: string[] = [];
    const calls = {
      ...callsOf("templates"),
      createWork: async (input: unknown) => {
        sent.push(input);
        return { workId: "new" };
      },
    };
    const host = {
      ...fakeHost(() => undefined),
      openWork: (workId: string) => opened.push(workId),
    };
    await using screen = await render(
      <HostContext value={host}>
        <CallsContext value={calls}>
          <div className="flex h-[900px] flex-col bg-background text-foreground">
            <ProjectScreen projectId="pickup" page="templates" />
          </div>
        </CallsContext>
      </HostContext>,
    );
    await screen.getByRole("button", { name: "Use Build, then review" }).click();
    const show = screen.getByRole("button", { name: "Show the drawing" });
    await expect.element(show).toBeDisabled();
    await screen.getByRole("textbox", { name: "What should be built?" }).fill("A status page");
    await screen.getByRole("textbox", { name: "Which command proves it?" }).fill("npm test");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => opened).toEqual(["new"]);
    expect(sent).toMatchObject([
      { from: { kind: "template", values: { what: "A status page", proof: "npm test" } } },
    ]);
  });

  it("adds a review step with the keyboard, says so, and takes it back", async () => {
    await using screen = await changing("edit").show();
    const card = screen.getByRole("button", { name: /^Build the retry queue\./ });
    await expect.element(card).toBeVisible();
    (card.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    const add = screen.getByRole("button", { name: /^Add a step after/ });
    await expect.element(add).toBeVisible();
    (add.element() as HTMLElement).focus();
    // The first kind of step is a review.
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByRole("menuitem", { name: "A review" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    const added = screen.getByRole("button", { name: /^Second review\./ });
    await expect.element(added).toBeVisible();
    await expect.element(screen.getByText(/now also does “Second review”/)).toBeVisible();
    await screen.getByRole("button", { name: "Undo" }).first().click();
    await expect.element(added).not.toBeInTheDocument();
    // Undo turned itself off. The keyboard stays in the panel.
    await expect.poll(() => document.activeElement === document.body).toBe(false);
  });

  it("gives the first problem the keyboard and mends what has one safe way", async () => {
    await using screen = await changing("edit-broken").show();
    const first = screen.getByRole("button", { name: "Go to the step Build it" }).first();
    await expect.element(first).toHaveFocus();
    const run = screen.getByRole("button", { name: "Run", exact: true });
    await expect.element(run).toBeDisabled();
    const fix = screen.getByRole("button", { name: "Fix it" });
    await expect.poll(() => fix.elements()).toHaveLength(2);
    await fix.first().click();
    await expect.poll(() => fix.elements().length).toBeLessThan(2);
    await expect.element(run).toBeDisabled();
  });

  it("never puts a letter into another text, whatever another window does meanwhile", async () => {
    const other = otherWindow("edit-blanks");
    await using screen = await changing("edit-blanks").show({ stepId: "build" });
    const field = screen.getByRole("textbox", { name: "What it is told" });
    await field.fill("");
    await userEvent.type(field, "Retry what failed, ");
    await other.saves((workflow) => ({ ...workflow, summary: "Their summary" }));
    await userEvent.keyboard("and tell me ");
    await other.saves((workflow) => ({
      ...workflow,
      steps: workflow.steps.map((step) =>
        step.kind === "agent" && step.id === "build" ? { ...step, brief: "Their brief" } : step,
      ),
    }));
    await userEvent.keyboard("when it ");
    await expect.element(field).toHaveValue("Retry what failed, and tell me when it ");
    await expect
      .element(screen.getByText(/is asked to do was changed elsewhere too/))
      .toBeVisible();
    await expect.element(screen.getByText("Theirs: Their brief")).toBeVisible();
    await other.saves((workflow) => ({
      ...workflow,
      steps: workflow.steps
        .filter((step) => step.id !== "build")
        .map((step) => ({ ...step, after: step.after.filter((id) => id !== "build") })),
      loops: workflow.loops.filter((loop) => loop.from !== "build" && loop.backTo !== "build"),
    }));
    await userEvent.keyboard("stops.");
    const whole = "Retry what failed, and tell me when it stops.";
    await expect.element(field).toHaveValue(whole);
    await expect.element(screen.getByText(/This step was removed elsewhere/)).toBeVisible();
    await screen.getByRole("button", { name: "Put it back with my text" }).click();
    await expect.poll(() => other.brief("build")).toBe(whole);
    await expect.element(screen.getByText("Saved.")).toBeVisible();
    expect(other.summary()).toBe("Their summary");
  });

  it.each([
    ["in the Plan over the drawing of a small window", { whole: "plan" }, 700],
    ["over the drawing beside the Plan", { whole: "plan" }, 1152],
    ["on the page of the workflow", { page: "workflow" }, 1152],
  ] as const)("says once that an answer was not saved: %s", async (_where, place, width) => {
    const changeWorkflow = () => Promise.reject(new Error("The connection was lost."));
    const example = liveExample("edit-blanks", () => ({ changeWorkflow }));
    await using screen = await example.show(place, width);
    await screen
      .getByRole("textbox", { name: "Which command proves that it works?" })
      .fill("npm test");
    const notes = () =>
      page
        .getByRole("alert")
        .filter({ hasText: "Not saved yet." })
        .elements()
        .filter((note) => note.checkVisibility() && note.closest("[inert]") === null);
    await expect.poll(notes).toHaveLength(1);
  });

  it("holds Run and Send while a change is not saved, and asks before leaving", async () => {
    await using screen = await changing("edit-failed").show({ stepId: "build" });
    await userEvent.type(screen.getByRole("textbox", { name: "What it is told" }), "x");
    await expect.element(screen.getByText("Not saved yet.").first()).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Run", exact: true })).toBeDisabled();
    await expect
      .element(screen.getByText(/Your last change is not saved yet/).first())
      .toBeVisible();
    await screen.getByRole("button", { name: "Back to the whole workflow" }).click();
    await openPlan();
    await screen.getByRole("textbox", { name: "What should be different?" }).fill("Shorter");
    await expect.element(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    const leaving = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);
  });

  it("takes one step for a double click, names it, and keeps the keyboard when it goes", async () => {
    await using screen = await changing("edit-commands").show({ stepId: "all" });
    await screen.getByRole("button", { name: /^Add a step after/ }).click();
    await page.getByRole("menuitem", { name: "A review" }).dblClick();
    const name = screen.getByRole("textbox", { name: "Name", exact: true });
    await expect.element(name).toHaveValue("Review the change");
    const second = screen.getByRole("button", { name: /^Second review\./ });
    await expect.element(second).not.toBeInTheDocument();
    // With the keyboard, the name of the new step is where the person goes on.
    const add = screen.getByRole("button", { name: /^Add a step after/ });
    (add.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByRole("menuitem").first()).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    await expect.element(name).toHaveFocus();
    await pressInMenu("Remove step");
    const card = () => document.activeElement?.closest("[data-step]")?.getAttribute("data-step");
    await expect.poll(card).toBeTruthy();
  });

  it("offers Stop anew for the next drawing, also when the state between was missed", async () => {
    let next = () => undefined as void;
    const example = liveExample("drawing-change", (base) => ({
      stopDrawing: () => new Promise<never>(() => undefined),
      watchWork: (input, onUpdate, onProblem) =>
        base.watchWork(
          input,
          (update) => {
            onUpdate(update);
            if (update.type !== "whole" || !update.work.drawnBy) return;
            const { work } = update;
            const drawnBy = { ...update.work.drawnBy, startedAt: "2030-01-01T00:00:00.000Z" };
            next = () => onUpdate({ type: "whole", work: { ...work, drawnBy } });
          },
          onProblem,
        ),
    }));
    await using screen = await example.show();
    const stop = screen.getByRole("button", { name: "Stop", exact: true });
    await stop.click();
    await expect.element(stop).toBeDisabled();
    next();
    await expect.element(stop).toBeEnabled();
  });
});
