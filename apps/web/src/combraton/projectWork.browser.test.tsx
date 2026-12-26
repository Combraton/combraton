// The page of one project and the table of all of them on their own, with a server of the test.
import "../index.css";

import type { WorkListUpdate, WorkRow } from "@combraton/drawing/views";
import { type Calls, CallsContext, type Host, HostContext } from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { exampleAway, exampleChats, exampleProjects } from "@combraton/web/examples/projects.ts";
import { ProjectScreen } from "@combraton/web/project-screen";
import { ProjectsPage } from "@combraton/web/projects-page";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { act, render } from "../../test/render";
import { aMoment } from "./liveExample";

async function shown(example: string, children: ReactNode, change: Partial<Host> = {}) {
  const base = callsOf(example);
  const updates = new Set<(update: WorkListUpdate) => void>();
  let rows: readonly WorkRow[] = [];
  const projectWork = vi.fn(base.projectWork);
  const calls: Calls = {
    ...base,
    projectWork,
    watchAllWork: (input, onUpdate, onProblem) => {
      updates.add(onUpdate);
      return base.watchAllWork(
        input,
        (update) => {
          if (update.type === "whole") rows = update.rows;
          onUpdate(update);
        },
        onProblem,
      );
    },
  };
  const host: Host = {
    ...fakeHost(() => undefined),
    ProjectChats: (props) => props.children(exampleChats(example)),
    ...change,
  };
  const screen = await render(
    <HostContext value={host}>
      <CallsContext value={calls}>
        <div className="flex h-dvh flex-col">{children}</div>
      </CallsContext>
    </HostContext>,
  );
  const changeRow = (workId: string, next: Partial<WorkRow>) =>
    act(() => {
      rows = rows.map((row) => (row.workId === workId ? { ...row, ...next } : row));
      for (const tell of updates) tell({ type: "whole", rows });
    });
  return Object.assign(screen, { projectWork, changeRow });
}

const ofProject = (example: string, change: Partial<Host> = {}) =>
  shown(example, <ProjectScreen projectId="fernpost" page="work" />, change);
const part = (name: string) => page.getByRole("region", { name });
const names = (within: string) =>
  [...part(within).element().querySelectorAll("h4")].map((one) => one.textContent);
const middle = ({ left, right }: DOMRect) => (left + right) / 2;

describe("the page of a project", () => {
  it("says what work gave to later work, with a line from the one card to the other", async () => {
    await page.viewport(1200, 900);
    await using _ = await ofProject("work");
    const words = page.getByText(/^Gave it a finding: “The SMS service/);
    await expect.element(words).toBeVisible();
    expect(names("Earlier")).toEqual([
      "Shorter message wording",
      "Duplicate pickup codes",
      "Provider delivery reports",
    ]);
    const line = page.elementLocator(
      document.querySelector<SVGPathElement>("svg path.stroke-line-loud[stroke-width='1.8']")!,
    );
    await expect.poll(() => line.element().getAttribute("d")).toMatch(/^M/);
    // Where a card changes its size, the line is drawn again a moment later.
    const farthest = () => {
      const drawn = line.element().getBoundingClientRect();
      const [from, to] = ["[data-earlier='work-reports']", "[data-now]"].map((one) =>
        document.querySelector(one)!.getBoundingClientRect(),
      );
      return Math.max(
        Math.abs(drawn.right - middle(from!)),
        Math.abs(drawn.left - middle(to!)),
        Math.abs(drawn.top - from!.bottom),
        Math.abs(drawn.bottom - to!.top),
      );
    };
    await expect.poll(farthest).toBeLessThan(3);
  });

  it("follows its work, and asks the server again only when a row changed", async () => {
    await using screen = await ofProject("work");
    await expect.element(part("Now").getByText("1 thing needs you")).toBeVisible();
    await aMoment();
    const asked = screen.projectWork.mock.calls.length;
    await screen.changeRow("work-now", {});
    await aMoment();
    expect(screen.projectWork).toHaveBeenCalledTimes(asked);
    await screen.changeRow("work-now", {
      state: "done",
      requests: 0,
      updatedAt: "2026-12-26T09:00:00.000Z",
    });
    await expect.element(page.getByText("Nothing is running")).toBeVisible();
    expect(names("Earlier")).toHaveLength(4);
    await expect.poll(() => screen.projectWork.mock.calls.length).toBe(asked + 1);
  });

  it("asks again when the window comes to the front, because files can change unseen", async () => {
    await using screen = await ofProject("work");
    await expect.element(part("Now").getByText("1 thing needs you")).toBeVisible();
    await aMoment();
    const asked = screen.projectWork.mock.calls.length;
    await act(() => void window.dispatchEvent(new FocusEvent("focus")));
    await expect.poll(() => screen.projectWork.mock.calls.length).toBe(asked + 1);
  });

  it("shows the first six of 200, and then all, with the keyboard at the first new one", async () => {
    await using _ = await ofProject("work-many");
    const all = page.getByRole("button", { name: "Show all (200)" });
    await expect.element(all).toBeVisible();
    expect(names("Earlier")).toHaveLength(6);
    (all.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => names("Earlier")).toHaveLength(200);
    await expect.poll(() => document.activeElement?.textContent).toBe("Piece of work 7");
  });

  it("opens a card with the keyboard, also that of a chat", async () => {
    const opened: string[] = [];
    await using _ = await ofProject("work-chats", {
      openChat: (chatId) => void opened.push(chatId),
      openWork: (workId) => void opened.push(workId),
    });
    const chat = page.getByRole("button", { name: "Move the docs" });
    await expect.element(chat).toBeVisible();
    (chat.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await page.getByRole("button", { name: "Provider delivery reports" }).click();
    expect(opened).toEqual(["chat-asks", "work-reports"]);
  });

  it("keeps what it knows while the connection is lost", async () => {
    await using _ = await ofProject("work-lost");
    await expect.element(page.getByText("The connection is lost.")).toBeVisible();
    expect(names("Now")).toEqual(["Retry failed pickup messages"]);
    // Nobody can say now whether it was merged.
    await expect
      .element(part("Earlier").getByText("Finished", { exact: true }).first())
      .toBeVisible();
  });
});

describe("the page of all projects", () => {
  const table = (example: string, onOpen = (_key: string) => undefined as void) =>
    shown(
      example,
      <ProjectsPage
        projects={exampleProjects(example)}
        away={exampleAway(example)}
        isHere
        onOpen={onOpen}
        onOpenFolder={() => undefined}
      />,
    );

  it.each([1200, 360])(
    "is a table with headings at %s px, and nothing is too wide",
    async (width) => {
      await page.viewport(width, 900);
      await using _ = await table("projects-long");
      const all = page.getByRole("table", { name: "All projects" });
      for (const name of ["Project", "Needs you", "Latest work", "Agents", "Last activity"]) {
        await expect.element(all.getByRole("columnheader", { name })).toBeInTheDocument();
      }
      await expect.element(all.getByRole("rowheader", { name: /^lumen-docs/ })).toBeVisible();
      await expect.element(all.getByRole("cell", { name: "No" }).first()).toBeVisible();
      const wide = [...document.querySelectorAll("table *")].filter(
        (one) => !one.closest(".sr-only") && one.getBoundingClientRect().right > width,
      );
      expect(wide).toEqual([]);
    },
  );

  it("puts what needs the person on top, and says which computer is not there", async () => {
    const opened: string[] = [];
    await using _ = await table("projects-computers", (key) => void opened.push(key));
    const order = page.getByRole("rowheader").elements();
    expect(order.map((one) => one.querySelector("button")?.textContent)).toEqual([
      "fernpost",
      "lumen-docs",
      "gridhouse-api",
      "sprout-cli",
    ]);
    expect(page.getByRole("cell", { name: "Not connected" }).elements()).toHaveLength(2);
    await page.getByRole("button", { name: "gridhouse-api" }).click();
    expect(opened).toEqual(["gridhouse-api"]);
  });

  it("names the computers that are not there, below the projects of the others", async () => {
    await using _ = await table("projects-away");
    await expect.element(page.getByRole("rowheader", { name: /^fernpost/ })).toBeVisible();
    await expect.element(page.getByText("Studio and Laptop are not connected.")).toBeVisible();
    await expect
      .element(page.getByText("Their projects show here when they are back."))
      .toBeVisible();
  });

  it("says so when there is no project", async () => {
    await using _ = await table("projects-none");
    await expect.element(page.getByText("There is no project yet")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Open a folder" })).toBeVisible();
  });
});
