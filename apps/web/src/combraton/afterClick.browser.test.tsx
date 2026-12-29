// What happens after a click: the panel makes room, Escape leads back, and the keyboard has a place.
import { CallsContext, HostContext, StepRowOfChat, type WorkPlace } from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { port } from "./drawnExample";
import { aMoment, liveExample, rememberPanel } from "./liveExample";

const build = { name: /^Build the retry queue\. / };
const panel = page.getByRole("complementary", { name: "Build the retry queue" });
const backToWorkflow = page.getByRole("button", { name: "Back to the whole workflow" });
const drawing = page.getByRole("button", { name: "Drawing", exact: true });

/** Takes the keyboard to nowhere, as a click on the ground of the drawing does. */
const letGo = () => (document.activeElement as HTMLElement | null)?.blur();

describe("Run, while the panel of a step is open", () => {
  it("closes the panel, so that the whole drawing is seen to begin", async () => {
    const began: unknown[] = [];
    const startRun = async (input: object) => {
      began.push(input);
      return { runId: "first" };
    };
    await using _ = await liveExample("draft", () => ({ startRun })).show({ stepId: "build" });
    await expect.element(panel).toBeVisible();
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await expect.element(panel).not.toBeInTheDocument();
    expect(began).toHaveLength(1);
  });
});

describe("Escape beside an open panel", () => {
  it("closes it wherever the keyboard is, and gives the keyboard to the card", async () => {
    await using screen = await liveExample("done").show({ stepId: "build" });
    await expect.element(panel).toBeVisible();
    letGo();
    await userEvent.keyboard("{Escape}");
    await expect.element(panel).not.toBeInTheDocument();
    await expect.element(screen.getByRole("button", build)).toHaveFocus();
  });

  it("closes it from the top line too", async () => {
    await using screen = await liveExample("done").show({ stepId: "build" });
    await expect.element(panel).toBeVisible();
    (drawing.element() as HTMLElement).focus();
    await userEvent.keyboard("{Escape}");
    await expect.element(panel).not.toBeInTheDocument();
    await expect.element(screen.getByRole("button", build)).toHaveFocus();
  });

  it("gives the keyboard to the card of the path that was open", async () => {
    const place = { stepId: "build", runId: "two-paths-run-1", paths: "both" } as const;
    await using _ = await liveExample("two-paths").show(place);
    await expect.element(panel).toBeVisible();
    letGo();
    await userEvent.keyboard("{Escape}");
    await expect.element(panel).not.toBeInTheDocument();
    const card = () => document.activeElement?.closest<HTMLElement>("[data-step]")?.dataset.step;
    await expect.poll(card).toBe("first:build");
  });

  it("ends an arrow that is being drawn first, and then closes the panel", async () => {
    await using screen = await liveExample("draft").show({ stepId: "build" });
    await expect.element(panel).toBeVisible();
    await userEvent.click(port("read"));
    const next = screen.getByText(/Choose the step after/);
    await expect.element(next).toBeVisible();
    letGo();
    await userEvent.keyboard("{Escape}");
    await expect.element(next).not.toBeInTheDocument();
    await expect.element(panel).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(panel).not.toBeInTheDocument();
  });

  it("leaves a menu of the app its Escape", async () => {
    const host = { isCovered: () => true };
    await using _ = await liveExample("done", undefined, { host }).show({ stepId: "build" });
    await expect.element(panel).toBeVisible();
    letGo();
    await userEvent.keyboard("{Escape}");
    await aMoment();
    await expect.element(panel).toBeVisible();
  });
});

describe("Escape on the pages beside the drawing", () => {
  const ground = page.getByRole("group", { name: "Zoom" });
  // The card that Tab reaches, so that the arrow keys go on from there.
  const isOnCard = () => document.activeElement?.matches("[data-step] > button[tabindex='0']");

  it("leads from the receipt back to the drawing", async () => {
    await using screen = await liveExample("done").show({ page: "receipt" });
    const title = screen.getByRole("heading", { name: "Receipt" });
    await expect.element(title).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(title).not.toBeInTheDocument();
    await expect.element(screen.getByRole("button", build)).toBeVisible();
    await expect.poll(isOnCard).toBe(true);
  });

  it("leads from the comparison back to the drawing", async () => {
    await using _ = await liveExample("two-paths").show({ page: "compare" });
    await expect.element(page.getByRole("button", { name: /^Take the new path/ })).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(ground).toBeVisible();
    await expect.poll(isOnCard).toBe(true);
  });

  it("closes an open question first", async () => {
    await using screen = await liveExample("done").show({ page: "receipt" });
    await screen.getByRole("button", { name: "Branch from a step" }).click();
    const question = screen.getByRole("dialog");
    await expect.element(question).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(question).not.toBeInTheDocument();
    await aMoment();
    await expect.element(screen.getByRole("heading", { name: "Receipt" })).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(screen.getByRole("button", build)).toBeVisible();
  });
});

/** Presses "Show it in the drawing" over the chat of a step, and gives the place it leads to. */
async function backFromChat(name: string, chatId: string) {
  let place: Partial<WorkPlace> = {};
  const host = {
    ...fakeHost(() => undefined),
    openWork: (_workId: string, next: Partial<WorkPlace> = {}) => {
      place = next;
    },
  };
  await using screen = await render(
    <HostContext value={host}>
      <CallsContext value={callsOf(name)}>
        <StepRowOfChat workId={name} chatId={chatId} />
      </CallsContext>
    </HostContext>,
  );
  await screen.getByRole("button", { name: "Show it in the drawing" }).click();
  return place;
}

describe("Show it in the drawing, from the chat of a step", () => {
  it("shows the drawing without the step, with the keyboard on the card", async () => {
    const place = await backFromChat("done", "done-chat-build");
    await using screen = await liveExample("done").show(place);
    await expect.element(screen.getByRole("button", build)).toHaveFocus();
    await expect.element(backToWorkflow).not.toBeInTheDocument();
  });

  it("finds the card also where both paths are drawn", async () => {
    // Both have room only while the panel of the whole workflow is hidden.
    using _hidden = rememberPanel("hidden");
    const place = await backFromChat("two-paths", "two-paths-chat-build");
    await using _ = await liveExample("two-paths").show(place);
    const card = () => document.activeElement?.closest<HTMLElement>("[data-step]")?.dataset.step;
    await expect.poll(card).toMatch(/:build$/);
  });
});
