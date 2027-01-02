// "Drawing" in a chat's header and the address of a chat's drawing agree on where a chat belongs.
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import {
  EnvironmentId,
  ProviderInstanceId,
  RunId,
  type ServerProvider,
  ThreadId,
} from "@combraton-base/contracts";
import type { WorkRow } from "@combraton/drawing/views";
import type { Calls } from "@combraton/web";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { RegistryContext } from "@effect/atom-react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import "../index.css";
import { render } from "../../test/render";
import { SidebarProvider } from "../components/ui/sidebar";
import { environmentPresentations } from "../state/presentation";
import { environmentThreadShells } from "../state/threads";
import { makeThreadFixture } from "../test-fixtures";
import { callsFor } from "./calls";
import { ChatDrawingSwitch } from "./ChatDrawingSwitch";
import { ChatRoutePage } from "./pages";
import { registryWith } from "./sidebarExample";

const chatId = ThreadId.make("chat");
const at = "2026-12-25T10:00:00.000Z";
const codex = {
  instanceId: ProviderInstanceId.make("codex"),
  driver: "codex",
  enabled: true,
  installed: true,
  status: "ready",
  auth: { status: "authenticated" },
  models: [],
} as unknown as ServerProvider;

// Each has a server of its own, because the work of a server is kept.
let servers = 0;

/** The app with one chat and one piece of work, first at the page of the chat. */
async function show(row: Partial<WorkRow>, path: (server: string) => string) {
  await page.viewport(1440, 900);
  const here = EnvironmentId.make(`place-${(servers += 1)}`);
  const threadRef = scopeThreadRef(here, chatId);
  const known = {
    workId: "work",
    archived: false,
    updatedAt: at,
    startedFromChat: chatId,
    heldChatIds: [],
    chats: [{ stepId: "build", name: "Build it", chatId, state: "done", endedAt: null }],
    ...row,
  };
  Object.assign(callsFor(here), callsOf("draft"), {
    watchAllWork: ((_input, onUpdate) => {
      onUpdate({ type: "whole", rows: [known as unknown as WorkRow] });
      return () => undefined;
    }) satisfies Calls["watchAllWork"],
  });
  const thread = makeThreadFixture({
    environmentId: here,
    id: chatId,
    title: "Show the last try",
    latestRun: {
      runId: RunId.make("last"),
      status: "completed",
      requestedAt: at,
      startedAt: at,
      completedAt: at,
    },
    runtime: { status: "completed", activeRunId: null },
  } as Parameters<typeof makeThreadFixture>[0]);
  const registry = registryWith((seed) => [
    seed(environmentThreadShells.threadShellAtom(threadRef), thread),
    seed(environmentPresentations.providersByEnvironmentAtom, new Map([[here, [codex]]])),
  ]);
  const root = createRootRoute();
  const route = (to: string, component: () => ReactNode) =>
    createRoute({ getParentRoute: () => root, path: to, component });
  const router = createRouter({
    routeTree: root.addChildren([
      route("/$environmentId/$threadId", () => <ChatDrawingSwitch threadRef={threadRef} />),
      route("/drawing/$environmentId/$chatId", () => (
        <SidebarProvider>
          <ChatRoutePage environmentId={here} chatId={chatId} />
        </SidebarProvider>
      )),
      route("/work/$environmentId/$workId", () => <p>The work</p>),
    ]),
    history: createMemoryHistory({ initialEntries: [path(here)] }),
  });
  await router.load();
  const screen = await render(
    <RegistryContext value={registry}>
      <RouterProvider router={router} />
    </RegistryContext>,
    { router: false },
  );
  const placeNow = () => {
    const { pathname, search } = router.state.location;
    return [pathname.replace(here, "server"), (search as { step?: string }).step ?? null];
  };
  return Object.assign(screen, { placeNow, router });
}

const later = { updatedAt: "2026-12-25T10:30:00.000Z" };
const ofStep = { startedFromChat: null, state: "running", heldChatIds: [chatId] } as const;
const drawing = ["/drawing/server/chat", null];

describe("the way from a chat to its drawing", () => {
  it.each<[string, Partial<WorkRow>, readonly (string | null)[]]>([
    ["draft", { state: "draft" }, ["/work/server/work", null]],
    ["draft in the archive", { state: "draft", archived: true }, drawing],
    ["work that goes on", { state: "paused", ...later }, ["/work/server/work", null]],
    ["work that is over", { state: "done", ...later }, drawing],
    ["step in other work", ofStep, ["/work/server/work", "build"]],
  ])("leads from the header of a chat with a %s to the right place", async (_what, row, place) => {
    await using screen = await show(row, (server) => `/${server}/chat`);
    await screen.getByRole("button", { name: "Drawing", exact: true }).click();
    await expect.poll(screen.placeNow).toEqual(place);
  });

  it("leads by “Chat” from a step's chat to the whole workflow, because neither side is on", async () => {
    await using screen = await show(ofStep, (server) => `/${server}/chat`);
    const chat = screen.getByRole("button", { name: "Chat", exact: true });
    await expect.element(chat).toHaveAttribute("aria-pressed", "false");
    await expect
      .element(screen.getByRole("button", { name: "Drawing", exact: true }))
      .toHaveAttribute("aria-pressed", "false");
    await chat.click();
    await expect.poll(screen.placeNow).toEqual(["/work/server/work", null]);
    expect(screen.router.state.location.search).toMatchObject({ page: "workflow", whole: "chat" });
  });

  it.each<[string, Partial<WorkRow>, string, string]>([
    ["draft", { state: "draft" }, "Open the drawing", "Add an agent"],
    ["draft in the archive", { state: "draft", archived: true }, "Add an agent", "Last drawing"],
    ["work that goes on", { state: "paused", ...later }, "Open the drawing", "Add an agent"],
    ["work that is over", { state: "done", ...later }, "Last drawing", "Open the drawing"],
  ])("shows at the typed address of a chat with a %s what fits", async (_what, row, has, not) => {
    await using screen = await show(row, (server) => `/drawing/${server}/chat`);
    const button = (name: string) => screen.getByRole("button", { name, exact: true });
    await expect.element(button(has)).toBeVisible();
    await expect.element(button(not)).not.toBeInTheDocument();
    expect(screen.placeNow()).toEqual(drawing);
  });

  it("leads from the typed address of a step's chat to that step", async () => {
    await using screen = await show(ofStep, (server) => `/drawing/${server}/chat`);
    await expect.poll(screen.placeNow).toEqual(["/work/server/work", "build"]);
  });
});
