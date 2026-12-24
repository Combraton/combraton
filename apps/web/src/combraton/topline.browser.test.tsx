// The top line of a piece of work in a narrow window, with every button that it can have.
import "../index.css";

import { CallsContext, HostContext } from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { WorkPage } from "@combraton/web/work-page";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { PageHeader } from "./PageHeader";

const drawing = { page: "drawing", runId: null, stepId: null } as const;

// What is left beside the sidebar in a window of 900, and in one of 1440.
it.each([
  { width: 644, lines: 2 },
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
