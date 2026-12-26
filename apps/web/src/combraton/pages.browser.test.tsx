// The address of a page can name a server that this browser does not know.
import "../index.css";

import { EnvironmentId } from "@combraton-base/contracts";
import { RegistryProvider } from "@effect/atom-react";
import type { ReactNode } from "react";
import { expect, it } from "vite-plus/test";

import { render } from "../../test/render";
import { SidebarProvider } from "../components/ui/sidebar";
import { environmentUnreachableAtom } from "../state/presentation";
import { ProjectRoutePage, WorkRoutePage } from "./pages";

const place = { page: "drawing", runId: null, stepId: null } as const;
const pages: readonly (readonly [string, () => ReactNode])[] = [
  [
    "a project",
    () => (
      <ProjectRoutePage environmentId="gone" projectId="project" page="memory" template={null} />
    ),
  ],
  ["a piece of work", () => <WorkRoutePage environmentId="gone" workId="work" place={place} />],
];

it.each(pages)("says so on the page of %s, and does not wait for ever", async (_, page) => {
  const isUnknown = environmentUnreachableAtom(EnvironmentId.make("gone"));
  await using screen = await render(
    <RegistryProvider initialValues={[[isUnknown, true]]}>
      <SidebarProvider>{page()}</SidebarProvider>
    </RegistryProvider>,
  );
  const says = screen.getByText("This browser is not connected to the server of this page.");
  await expect.element(says).toBeVisible();
});
