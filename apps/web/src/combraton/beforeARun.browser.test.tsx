// The way from the settings of a project to its page "Before a run".
import { EnvironmentId, ProjectId } from "@combraton-base/contracts";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { expect, it } from "vite-plus/test";

import { render } from "../../test/render";
import { BeforeARunSettings } from "./BeforeARunSettings";

it("opens the page of the checkout that was pressed", async () => {
  const checkout = (id: string) => ({
    environmentId: EnvironmentId.make("mac"),
    id: ProjectId.make(id),
    workspaceRoot: `/code/${id}`,
  });
  const route = createRootRoute({
    component: () => <BeforeARunSettings checkouts={[checkout("shop"), checkout("copy")]} />,
    notFoundComponent: () => null,
  });
  const router = createRouter({
    routeTree: route,
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await router.load();
  await using screen = await render(<RouterProvider router={router} />, { router: false });
  await expect.element(screen.getByRole("heading", { name: "Before a run" })).toBeVisible();
  await expect.element(screen.getByText("/code/copy")).toBeVisible();
  await screen.getByRole("button", { name: "Open" }).nth(1).click();
  await expect.poll(() => router.state.location.pathname).toBe("/project/mac/copy/setup");
});
