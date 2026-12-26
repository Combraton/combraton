// A made up sidebar for tests: two projects with chats and work, some of which wait for the person.
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import type { EnvironmentThreadShell } from "@combraton-base/client-runtime/state/shell";
import {
  type AuthSessionState,
  AuthStandardClientScopes,
  EnvironmentId,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  RunId,
  type ServerConfig,
  ThreadId,
} from "@combraton-base/contracts";
import type { WorkRow } from "@combraton/drawing/views";
import { AsyncResult, Atom, AtomRegistry } from "effect/reactivity";

import { sidebarProviderEntriesAtom } from "../components/Sidebar";
import type { SidebarProviderEntry } from "../components/sidebar/SidebarThreadRow";
import { environmentCatalog } from "../connection/catalog";
import { environmentServerConfigsAtom } from "../state/server";
import { environmentPresentations } from "../state/presentation";
import { environmentProjects } from "../state/projects";
import { environmentSession } from "../state/session";
import { environmentThreadShells } from "../state/threads";
import { makeThreadFixture, type ThreadFixtureOverrides } from "../test-fixtures";
import type { Project } from "../types";
import { placedRowsAtom } from "./allWork";
import type { PlacedRow } from "./sidebarRows";

// The server of the example.
const here = EnvironmentId.make("local");

/** The time of the example. */
export const now = "2026-12-25T12:00";

const agoAt = (minutes: number) =>
  new Date(Date.parse(`${now}:00.000Z`) - minutes * 60_000).toISOString();

const project = (id: string): Project => ({
  id: ProjectId.make(id),
  environmentId: here,
  title: id,
  workspaceRoot: `/projects/${id}`,
  repositoryIdentity: null,
  defaultModelSelection: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  scripts: [],
});

const projects = [project("parcelbay"), project("fernpost")];

/** One chat that finished some minutes ago, and that the person has read. */
export function chat(
  id: string,
  title: string,
  minutes: number,
  change: ThreadFixtureOverrides & { readonly agent?: string } = {},
): EnvironmentThreadShell {
  const { agent = "claudeAgent", ...rest } = change;
  const at = agoAt(minutes);
  const instanceId = ProviderInstanceId.make(agent);
  return makeThreadFixture({
    environmentId: here,
    id: ThreadId.make(id),
    projectId: ProjectId.make("parcelbay"),
    title,
    modelSelection: { instanceId, model: "model" },
    latestUserMessageAt: at,
    lastVisitedAt: agoAt(0),
    runtime: null,
    latestRun: {
      runId: RunId.make(`run-${id}`),
      status: "completed",
      requestedAt: at,
      startedAt: at,
      completedAt: at,
      assistantMessageId: null,
    },
    ...rest,
  });
}

/** One piece of work that changed some minutes ago. */
export const work = (
  workId: string,
  title: string,
  minutes: number,
  change: Partial<WorkRow> = {},
): PlacedRow => ({
  environmentId: here,
  row: {
    workId,
    projectId: "parcelbay",
    title,
    state: "running",
    stepsDone: 3,
    steps: 7,
    requests: 0,
    requestIds: [],
    pausedRunIds: [],
    now: "",
    updatedAt: agoAt(minutes),
    archived: false,
    startedFromChat: null,
    chats: [],
    heldChatIds: [],
    ...change,
  },
});

const fernpost = ProjectId.make("fernpost");
const step = (name: string, state: "done" | "working") => ({
  stepId: name,
  name,
  chatId: name,
  state,
  endedAt: null,
});

/** The chats of the example. */
export const chats = [
  chat("asks", "Which date format do the invoices use?", 25, {
    hasPendingUserInput: true,
    projectId: fernpost,
  }),
  chat("flaky", "Why does the label test fail on Mondays?", 120, { agent: "codex" }),
  chat("readme", "Shorten the readme", 60 * 24 * 9),
  chat("invoice", "Round the totals of an invoice", 60 * 24 * 2, { projectId: fernpost }),
];

/** The work of the example. */
export const placedWork = [
  work("retry", "Retry failed pickup messages without sending one twice", 0, {
    chats: [step("Find the cause", "done"), step("Write the change", "working")],
  }),
  work("stamps", "Print two stamps on one label", 12, {
    state: "needsYou",
    stepsDone: 2,
    requests: 1,
    projectId: "fernpost",
  }),
  work("speed", "Make the search of parcels faster", 60 * 24 * 3, { state: "done", stepsDone: 7 }),
];

const agent = (id: string, displayName: string): [string, SidebarProviderEntry] => [
  id,
  {
    instanceId: ProviderInstanceId.make(id),
    driverKind: ProviderDriverKind.make(id),
    enabled: true,
    displayName,
    models: [],
  },
];

const agents = new Map([
  [here, new Map([agent("claudeAgent", "Claude Code"), agent("codex", "Codex")])],
]);

// Only what the sidebar reads of a server.
const serverConfigs = new Map([
  [
    here,
    { environment: { capabilities: {} }, settings: {}, providers: [] } as unknown as ServerConfig,
  ],
]);

const session: AuthSessionState = {
  authenticated: true,
  auth: {
    policy: "loopback-browser",
    bootstrapMethods: ["one-time-token"],
    sessionMethods: ["browser-session-cookie"],
    sessionCookieName: "session",
  },
  scopes: AuthStandardClientScopes,
};

type Seed = <A>(atom: Atom.Atom<A>, value: A) => ReturnType<typeof Atom.initialValue>;

/** The state of an app with no connection, in which only these values are known. */
export function registryWith(
  seeds: (seed: Seed) => readonly ReturnType<Seed>[],
): AtomRegistry.AtomRegistry {
  const atoms: Atom.Atom<unknown>[] = [];
  const seed: Seed = (atom, value) => {
    atoms.push(atom);
    return Atom.initialValue(atom, value, { skipInitialRun: true });
  };
  const noConnections = { isReady: true, entries: new Map() };
  const registry = AtomRegistry.make({
    initialValues: [
      // The rest would follow the connections of the app, of which a test has none.
      seed(environmentCatalog.catalogAtom, AsyncResult.success(noConnections)),
      ...seeds(seed),
    ],
  });
  for (const atom of atoms) registry.mount(atom);
  return registry;
}

/** The state of an app that knows only these chats and this work. */
export const registryOf = (
  shells: readonly EnvironmentThreadShell[],
  placed: readonly PlacedRow[],
): AtomRegistry.AtomRegistry =>
  registryWith((seed) => [
    seed(environmentProjects.projectsAtom, projects),
    seed(environmentThreadShells.quietThreadShellsAtom, shells),
    seed(environmentThreadShells.visibleThreadShellsAtom, shells),
    ...shells.map((one) =>
      seed(environmentThreadShells.threadShellAtom(scopeThreadRef(here, one.id)), one),
    ),
    seed(environmentPresentations.serverConfigsAtom, serverConfigs),
    seed(environmentServerConfigsAtom, serverConfigs),
    seed(environmentSession.sessionStateAtom(here), AsyncResult.success(session)),
    seed(sidebarProviderEntriesAtom, agents),
    seed(placedRowsAtom, placed),
  ]);
