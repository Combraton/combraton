// When the page of all projects says its number: a computer that is off holds up nothing.
import "../index.css";

import {
  AVAILABLE_CONNECTION_STATE,
  BearerConnectionTarget,
  PrimaryConnectionTarget,
  type SupervisorConnectionState,
} from "@combraton-base/client-runtime/connection";
import type { EnvironmentCatalogState } from "@combraton-base/client-runtime/state/connections";
import { EMPTY_SHELL_STATE } from "@combraton-base/client-runtime/state/shell";
import { EnvironmentId } from "@combraton-base/contracts";
import { RegistryContext } from "@effect/atom-react";
import * as Option from "effect/Option";
import { AsyncResult, AtomRegistry } from "effect/reactivity";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { SidebarProvider } from "../components/ui/sidebar";
import { environmentCatalog } from "../connection/catalog";
import { environmentShell } from "../state/shell";
import { useAllProjects } from "./allProjects";
import { ProjectsRoutePage } from "./pages";

const own = EnvironmentId.make("own");
const laptop = EnvironmentId.make("laptop");

const targetOf = (environmentId: EnvironmentId) => {
  const about = { environmentId, label: environmentId };
  const base = "example.test";
  return environmentId === own
    ? new PrimaryConnectionTarget({
        ...about,
        httpBaseUrl: `https://${base}`,
        wsBaseUrl: `wss://${base}`,
      })
    : new BearerConnectionTarget({ ...about, connectionId: environmentId });
};
const catalogOf = (...ids: readonly EnvironmentId[]): EnvironmentCatalogState => ({
  isReady: true,
  entries: new Map(
    ids.map((id) => [id, { target: targetOf(id), profile: Option.none(), enabled: true }]),
  ),
});
const answered = {
  ...EMPTY_SHELL_STATE,
  status: "live" as const,
  snapshot: Option.some({
    schemaVersion: 1 as const,
    snapshotSequence: 1,
    projects: [],
    threads: [],
    archivedThreads: [],
  }),
};
const isIn = (phase: SupervisorConnectionState["phase"]) =>
  AsyncResult.success({ ...AVAILABLE_CONNECTION_STATE, desired: true, phase });

// The person's own computer has answered, and the laptop never did.
function withLaptop(phase: SupervisorConnectionState["phase"]) {
  const state = environmentCatalog.stateAtom(laptop);
  const registry = AtomRegistry.make({
    initialValues: [
      [environmentCatalog.catalogAtom, AsyncResult.success(catalogOf(own, laptop))],
      [environmentCatalog.stateAtom(own), isIn("connected")],
      [environmentShell.stateValueAtom(own), answered],
      [state, isIn(phase)],
      [environmentShell.stateValueAtom(laptop), EMPTY_SHELL_STATE],
    ],
  });
  return registry;
}

const Says = () => <p>{useAllProjects().isHere ? "All known" : "Still loading"}</p>;

it("waits for a computer that is being reached, and not for one that is off", async () => {
  for (const [phase, words] of [
    ["connecting", "Still loading"],
    ["offline", "All known"],
  ] as const) {
    const registry = withLaptop(phase);
    await using screen = await render(
      <RegistryContext value={registry}>
        <Says />
      </RegistryContext>,
    );
    await expect.element(screen.getByText(words)).toBeVisible();
  }
});

it("does not go back to loading each time the app tries to reach it again", async () => {
  const shown = (phase: SupervisorConnectionState["phase"]) => (
    <RegistryContext value={withLaptop(phase)}>
      <Says />
    </RegistryContext>
  );
  await using screen = await render(shown("offline"));
  await expect.element(screen.getByText("All known")).toBeVisible();
  await screen.rerender(shown("connecting"));
  await expect.element(screen.getByText("All known")).toBeVisible();
});

it("says so when the app knows no computer at all", async () => {
  vi.stubGlobal("desktopBridge", { getLocalEnvironmentEnabled: () => false });
  const registry = AtomRegistry.make({
    initialValues: [[environmentCatalog.catalogAtom, AsyncResult.success(catalogOf())]],
  });
  await using _ = await render(
    <RegistryContext value={registry}>
      <SidebarProvider>
        <ProjectsRoutePage />
      </SidebarProvider>
    </RegistryContext>,
  );
  vi.unstubAllGlobals();
  await expect
    .element(page.getByText("This browser is not connected to the server of this page."))
    .toBeVisible();
});
