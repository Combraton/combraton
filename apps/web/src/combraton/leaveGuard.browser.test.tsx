// Back and Forward of the browser itself, on the page of a template with changes that are not saved.
import "../index.css";

import {
  createBrowserHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { LeaveGuard } from "./LeaveGuard";

const start = window.location.pathname;
const question = () => page.getByRole("dialog", { name: "Leave without saving?" });

function openRouter(isUnsaved: () => boolean, onLeave: () => void) {
  const guard = () => <LeaveGuard isSaving={false} isUnsaved={isUnsaved} onLeave={onLeave} />;
  const history = createBrowserHistory();
  const router = createRouter({
    routeTree: createRootRoute({ component: guard, notFoundComponent: guard }),
    history,
  });
  const at = () => new URLSearchParams(window.location.search).toString();
  return {
    router,
    at,
    // The router makes one entry of several that come in the same moment, so each waits for its own.
    goTo: async (query: string) => {
      history.push(`${start}?${query}`, undefined, { ignoreBlocker: true });
      await expect.poll(at).toBe(query);
    },
    [Symbol.dispose]: () => {
      history.destroy();
      window.history.replaceState(null, "", start);
    },
  };
}

describe("the way back out of a template", () => {
  it("asks before the changes are lost, but not between two steps of it", async () => {
    let isUnsaved = true;
    using place = openRouter(
      () => isUnsaved,
      () => {
        isUnsaved = false;
      },
    );
    await using _screen = await render(<RouterProvider router={place.router} />, { router: false });
    for (const query of ["page=list", "template=mine", "template=mine&step=build"]) {
      await place.goTo(query);
    }
    window.history.back();
    await expect.poll(place.at).toBe("template=mine");
    await expect.element(question()).not.toBeInTheDocument();
    window.history.back();
    await question().getByRole("button", { name: "Stay here" }).click();
    await expect.poll(place.at).toBe("template=mine");
    window.history.back();
    await question().getByRole("button", { name: "Leave without saving" }).click();
    await expect.poll(place.at).toBe("page=list");
    await expect.element(question()).not.toBeInTheDocument();
  });

  it("lets the person go at once when nothing would be lost", async () => {
    using place = openRouter(
      () => false,
      () => undefined,
    );
    await using _screen = await render(<RouterProvider router={place.router} />, { router: false });
    for (const query of ["page=list", "template=mine"]) await place.goTo(query);
    window.history.back();
    await expect.poll(place.at).toBe("page=list");
    await expect.element(question()).not.toBeInTheDocument();
  });
});
