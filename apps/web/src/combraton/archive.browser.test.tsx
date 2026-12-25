// Archiving a piece of work and bringing it back: in the sidebar, on its page and in the settings.
import "../index.css";

import { CallError, type WorkRow, type WorkState } from "@combraton/drawing/views";
import { WorkItem } from "@combraton/web";
import { rows } from "@combraton/web/examples/works.ts";
import { describe, expect, it, vi } from "vite-plus/test";

import { render } from "../../test/render";
import settings from "../components/settings/ArchivedThreadsPanel.tsx?raw";
import { toastManager } from "../components/ui/toast";
import { undoLatestThreadAction, useThreadUndoNotice } from "../hooks/showThreadUndoNotice";
import { ArchivedWorkList } from "./ArchivedWork";
import { archive, archiveAfterAsking } from "./archiveWork";
import { liveExample } from "./liveExample";

const nothing = () => undefined;
const title = "Retry the pickup messages";
const [first] = rows;

function Row({
  state,
  archiveWork,
}: {
  readonly state: WorkState;
  readonly archiveWork: Parameters<typeof archive>[0]["archiveWork"];
}) {
  const row: WorkRow = { ...first!, workId: "w", title, state, chats: [] };
  return (
    <ul className="w-60">
      <WorkItem
        row={row}
        unfolded={null}
        onUnfold={() => undefined}
        time="now"
        places={[]}
        open={false}
        openChatId={null}
        onOpenWork={nothing}
        onOpenChat={nothing}
        onArchive={() => void archive({ key: "here:w", workId: "w", archiveWork })}
      />
    </ul>
  );
}

// As a person does it: the pointer comes onto the row, and then onto the button.
async function clickArchive(screen: Awaited<ReturnType<typeof render>>) {
  await screen.getByRole("button", { name: new RegExp(`^${title}`) }).hover();
  await screen.getByRole("button", { name: `Archive ${title}` }).click();
}

const answers = () => {
  const sent: unknown[] = [];
  const archiveWork = async (input: unknown) => {
    sent.push(input);
    return {};
  };
  return { sent, archiveWork };
};

describe("a row of work in the sidebar", () => {
  it.each(["done", "ended", "draft", "couldNotDraw"] as const)(
    "can be archived when it is %s, with the button that the pointer or the keyboard brings",
    async (state) => {
      await using screen = await render(<Row state={state} {...answers()} />);
      const button = screen.getByRole("button", { name: `Archive ${title}` });
      await expect.element(button).toHaveStyle({ opacity: "0" });
      await screen.getByRole("button", { name: new RegExp(`^${title}`) }).hover();
      await expect.element(button).toHaveStyle({ opacity: "1" });
    },
  );

  it.each(["drawing", "running", "paused", "needsYou"] as const)(
    "has no such button while it is %s",
    async (state) => {
      await using screen = await render(<Row state={state} {...answers()} />);
      await expect.element(screen.getByText(title)).toBeVisible();
      await expect
        .element(screen.getByRole("button", { name: `Archive ${title}` }))
        .not.toBeInTheDocument();
    },
  );

  it("archives, and Undo brings it back as with a chat", async () => {
    const { sent, archiveWork } = answers();
    await using screen = await render(<Row state="done" archiveWork={archiveWork} />);
    await clickArchive(screen);
    await expect.poll(() => useThreadUndoNotice.getState().notice?.action).toBe("ArchivedWork");
    undoLatestThreadAction();
    await expect
      .poll(() => sent)
      .toEqual([
        { workId: "w", archived: true },
        { workId: "w", archived: false },
      ]);
  });

  it("says both sentences of the server when it refuses all the same", async () => {
    using said = vi.spyOn(toastManager, "add");
    const refused = new CallError({
      reason: "notNow",
      message: "This work is still running.",
      nextAction: "End the run first, then archive it.",
    });
    await using screen = await render(
      <Row state="done" archiveWork={() => Promise.reject(refused)} />,
    );
    await clickArchive(screen);
    await expect.poll(() => said.mock.calls.length).toBe(1);
    expect(said.mock.calls[0]?.[0]).toMatchObject({
      title: "Failed to archive work",
      description: "This work is still running. End the run first, then archive it.",
    });
    expect(useThreadUndoNotice.getState().notice).toBeNull();
  });
});

describe("the page of archived work", () => {
  it("stays, says so, and brings the work back", async () => {
    const sent: unknown[] = [];
    const live = liveExample("done", () => ({
      watchAllWork: (_input, onUpdate) => {
        const all = rows.map((row) => ({ ...row, archived: row.workId === "done" }));
        onUpdate({ type: "whole", rows: all });
        return nothing;
      },
      archiveWork: async (input) => {
        sent.push(input);
        return {};
      },
    }));
    await using screen = await live.show();
    await expect.element(screen.getByText("This work is archived.")).toBeVisible();
    await screen.getByRole("button", { name: "Unarchive" }).click();
    await expect.poll(() => sent).toEqual([{ workId: "done", archived: false }]);
  });

  it("says nothing of it for work that is not archived", async () => {
    await using screen = await liveExample("done").show();
    await expect.element(screen.getByRole("heading").first()).toBeVisible();
    await expect.element(screen.getByText("This work is archived.")).not.toBeInTheDocument();
  });
});

describe("the archived work in the settings", () => {
  it("is listed with its project, and each has the button that brings it back", async () => {
    const back: string[] = [];
    await using screen = await render(
      <ArchivedWorkList
        work={[{ key: "here:w", title, projectName: "pickup" }]}
        onUnarchive={(key) => back.push(key)}
      />,
    );
    await expect.element(screen.getByRole("heading", { name: "Archived work" })).toBeVisible();
    await expect.element(screen.getByText("pickup", { exact: true })).toBeVisible();
    await screen.getByRole("button", { name: `Unarchive ${title}` }).click();
    expect(back).toEqual(["here:w"]);
  });

  it("is not there while nothing is archived", async () => {
    await using screen = await render(<ArchivedWorkList work={[]} onUnarchive={nothing} />);
    await expect.element(screen.getByText("Archived work")).not.toBeInTheDocument();
  });
});

describe("the question before it is archived", () => {
  // The row can change while the question stands open. An agent that draws it would be stopped.
  it.each([
    { then: "done", yes: true, archived: 1 },
    { then: "drawing", yes: true, archived: 0 },
    { then: "running", yes: true, archived: 0 },
    { then: undefined, yes: true, archived: 0 },
    { then: "done", yes: false, archived: 0 },
  ] as const)("looks again: $then after $yes", async ({ then, yes, archived }) => {
    const { sent, archiveWork } = answers();
    await archiveAfterAsking({
      key: "here:w",
      workId: "w",
      archiveWork,
      ask: async () => yes,
      stateNow: () => then,
    });
    expect(sent).toHaveLength(archived);
  });
});

describe("the settings page with nothing but archived work", () => {
  it("does not say that nothing is archived", () => {
    expect(settings).toContain("empty && hasArchivedWork ? null");
  });
});
