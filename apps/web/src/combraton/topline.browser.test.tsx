// The top line of our pages in a narrow window, with every button that it can have.
import "../index.css";

import { CallsContext, HostContext } from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { ProjectScreen } from "@combraton/web/project-screen";
import { WorkPage } from "@combraton/web/work-page";
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { PageHeader } from "./PageHeader";

const drawing = { page: "drawing", runId: null, stepId: null } as const;

const more = page.getByRole("button", { name: "More", exact: true });

it("keeps only what needs the person in a small window, and the rest behind one button", async () => {
  await page.viewport(900, 640);
  const went: string[] = [];
  const openProject = (_projectId: string, to: string) => void went.push(to);
  await using screen = await render(
    <HostContext value={{ ...fakeHost(() => undefined), PageHeader, openProject }}>
      <CallsContext value={callsOf("running")}>
        <WorkPage workId="running" place={drawing} note={<p>A question of the app</p>} />
      </CallsContext>
    </HostContext>,
  );
  const memory = screen.getByRole("button", { name: "Memory" });
  await expect.element(screen.getByRole("button", { name: /^Needs you/ })).toBeVisible();
  await expect.element(memory).not.toBeInTheDocument();
  // What the app asks waits there too, and takes no line from the drawing.
  await expect.element(screen.getByText("A question of the app")).not.toBeVisible();
  await more.click();
  await expect.element(memory).toBeVisible();
  await expect.element(screen.getByText("A question of the app")).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(memory).not.toBeInTheDocument();
  await expect.element(more).toHaveFocus();
  await more.click();
  await memory.click();
  expect(went).toEqual(["memory"]);
  await expect.element(more).toHaveAttribute("aria-expanded", "false");
});

it("closes the rest of the links when the person presses elsewhere", async () => {
  await page.viewport(900, 640);
  await using screen = await render(
    <HostContext value={{ ...fakeHost(() => undefined), PageHeader }}>
      <CallsContext value={callsOf("running")}>
        <WorkPage workId="running" place={drawing} />
      </CallsContext>
    </HostContext>,
  );
  await more.click();
  await expect.element(screen.getByRole("button", { name: "Memory" })).toBeVisible();
  await screen.getByRole("heading", { level: 1 }).click();
  await expect.element(more).toHaveAttribute("aria-expanded", "false");
});

it.each([
  { width: 900, isThere: true },
  { width: 640, isThere: false },
])("names the project at $width where there is room: $isThere", async ({ width, isThere }) => {
  await page.viewport(width, 640);
  await using screen = await render(
    <HostContext value={{ ...fakeHost(() => undefined), PageHeader }}>
      <CallsContext value={callsOf("running")}>
        <WorkPage workId="running" place={drawing} />
      </CallsContext>
    </HostContext>,
  );
  const name = screen.getByRole("heading", { level: 1 });
  await expect.element(name).toBeVisible();
  expect(name.element().scrollWidth).toBeLessThanOrEqual(name.element().clientWidth);
  expect(screen.getByRole("button", { name: "Fernpost" }).elements()).toHaveLength(isThere ? 1 : 0);
});

// What is left beside the sidebar in a window of 900, and in one of 1440.
it.each([
  { width: 644, lines: 1 },
  { width: 1184, lines: 1 },
])("shows the name and every button at $width", async ({ width, lines }) => {
  await page.viewport(width, 900);
  await using screen = await render(
    <HostContext value={{ ...fakeHost(() => undefined), PageHeader }}>
      <CallsContext value={callsOf("two-paths")}>
        <WorkPage workId="two-paths" place={drawing} />
      </CallsContext>
    </HostContext>,
  );
  const links = screen.getByRole("navigation", { name: "This work and its project" });
  await expect.element(links).toBeVisible();
  if (more.elements().length > 0) await more.click();
  await expect.element(links.getByRole("button", { name: "Compare" })).toBeVisible();
  await expect.element(links.getByRole("button", { name: "Receipt" })).toBeVisible();
  await expect.element(links.getByRole("button", { name: /^Needs you/ })).toBeVisible();
  const nav = links.element();
  expect(nav.scrollWidth).toBeLessThanOrEqual(nav.clientWidth);
  expect(nav.getBoundingClientRect().right).toBeLessThanOrEqual(width);
  const name = screen.getByRole("heading", { level: 1 }).element();
  // The narrowest place for 12 signs of an ordinary name.
  expect(name.clientWidth).toBeGreaterThan(100);
  const isBelow = nav.getBoundingClientRect().top >= name.getBoundingClientRect().bottom;
  expect(isBelow ? 2 : 1).toBe(lines);
  // On one line it is as high as the top line of the app, and it grows only for the second.
  const top = nav.closest("header");
  if (top === null) throw new Error("The links are not in the top line.");
  expect(top.offsetHeight === Number.parseFloat(getComputedStyle(top).minHeight)).toBe(lines === 1);
});

it.each([
  { name: "Needs you", shown: "needsYou" },
  { name: "All steps", shown: "steps" },
] as const)("lights only the link $name on its page", async ({ name, shown }) => {
  await page.viewport(1184, 900);
  await using screen = await render(
    <HostContext value={{ ...fakeHost(() => undefined), PageHeader }}>
      <CallsContext value={callsOf("two-paths")}>
        <WorkPage workId="two-paths" place={{ ...drawing, page: shown }} />
      </CallsContext>
    </HostContext>,
  );
  const links = screen.getByRole("navigation", { name: "This work and its project" });
  await expect.element(links.getByRole("button", { name: "Receipt" })).toBeVisible();
  const lit = [...links.element().querySelectorAll("button[aria-pressed]")].filter(
    (one) => !/transparent|, 0\)/.test(getComputedStyle(one).borderTopColor),
  );
  expect(lit.map((one) => one.textContent.replace(/\d+$/, ""))).toEqual([name]);
});

it.each([
  { name: "Compare", shown: "compare" },
  { name: "Receipt", shown: "receipt" },
] as const)(
  "has only the links of every page on $name, and one heading",
  async ({ name, shown }) => {
    await page.viewport(1184, 900);
    const went: string[] = [];
    const openProject = (_projectId: string, to: string) => void went.push(to);
    await using screen = await render(
      <HostContext value={{ ...fakeHost(() => undefined), PageHeader, openProject }}>
        <CallsContext value={callsOf("two-paths")}>
          <WorkPage workId="two-paths" place={{ ...drawing, page: shown }} />
        </CallsContext>
      </HostContext>,
    );
    const links = screen.getByRole("navigation", { name: "This work and its project" });
    await expect.element(links.getByRole("button", { name: "Memory" })).toBeVisible();
    const words = links.elements()[0]!.querySelectorAll("button[aria-pressed]");
    expect([...words].map((one) => one.textContent.replace(/\d+$/, ""))).toEqual([
      "Needs you",
      "Memory",
      "Templates",
    ]);
    await expect.element(screen.getByRole("heading", { name, exact: true })).toBeVisible();
    expect(screen.getByRole("heading", { name, exact: true }).elements()).toHaveLength(1);
    await screen.getByRole("button", { name: "Fernpost" }).click();
    expect(went).toEqual(["work"]);
  },
);

// A phone, and what is left beside the sidebar in a window of 900, and in one of 1440.
it.each([
  { width: 360, lines: 2 },
  { width: 644, lines: 1 },
  { width: 1184, lines: 1 },
])("shows each page of a project and the way back at $width", async ({ width, lines }) => {
  await page.viewport(width, 900);
  const projectName = () => "The shop of the neighbour at the corner, with its counters";
  await using screen = await render(
    <HostContext value={{ ...fakeHost(() => undefined), PageHeader, projectName }}>
      <CallsContext value={callsOf("memory")}>
        <ProjectScreen projectId="fernpost" page="memory" />
      </CallsContext>
    </HostContext>,
  );
  const boxOf = (one: { element: () => Element }) => one.element().getBoundingClientRect();
  const pages = boxOf(screen.getByRole("navigation", { name: /this project$/ }));
  const back = boxOf(screen.getByRole("button", { name: "Back" }));
  const name = boxOf(screen.getByText(projectName()));
  const title = boxOf(screen.getByRole("heading", { level: 1, name: "Memory" }));
  expect(pages.right).toBeLessThanOrEqual(width);
  expect(name.width).toBeGreaterThan(100);
  expect(name.left).toBeGreaterThanOrEqual(back.right);
  expect(title.left).toBeGreaterThan(name.right);
  expect(title.right).toBeLessThanOrEqual(width);
  if (lines === 1) expect(pages.left).toBeGreaterThan(title.right);
  else expect(pages.top).toBeGreaterThanOrEqual(back.bottom);
});
