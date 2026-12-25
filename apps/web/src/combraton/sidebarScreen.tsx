// The real sidebar over the made-up projects, for the browser tests.
import { minuteTick } from "@combraton-base/client-runtime/clock";
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import type { EnvironmentThreadShell } from "@combraton-base/client-runtime/state/shell";
import { RegistryContext } from "@effect/atom-react";
import type { Atom } from "effect/reactivity";
import { vi } from "vite-plus/test";
import { type Locator, page } from "vite-plus/test/browser";

import { act, render } from "../../test/render";
import Sidebar from "../components/Sidebar";
import { SidebarProvider } from "../components/ui/sidebar";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { environmentThreadShells } from "../state/threads";
import { useThreadSelectionStore } from "../threadSelectionStore";
import { useUiStateStore } from "../uiStateStore";
import { placedRowsAtom } from "./allWork";
import * as example from "./sidebarExample";
import type { PlacedRow } from "./sidebarRows";

/** The sidebar on screen. `changeChats` and `changeWork` are news from the server. */
export async function openSidebar(
  chats: readonly EnvironmentThreadShell[] = example.chats,
  work: readonly PlacedRow[] = example.placedWork,
) {
  await using stack = new AsyncDisposableStack();
  const registry = example.registryOf(chats, work);
  // What the app reads outside of a component comes from the same state.
  stack.use(vi.spyOn(appAtomRegistry, "get").mockImplementation((atom) => registry.get(atom)));
  stack.use(vi.spyOn(minuteTick, "getSnapshot").mockReturnValue(example.now));
  stack.defer(() => {
    useThreadSelectionStore.getState().clearSelection();
    useUiStateStore.getState().setSidebarProjectScopeKeys([]);
  });
  await page.viewport(900, 1000);
  const screen = stack.use(
    await render(
      <RegistryContext value={registry}>
        <SidebarProvider>
          {/* As in the app, the width does not grow with the letters. */}
          <div data-app-sidebar className="flex h-[900px] w-[256px] flex-col bg-sidebar">
            <Sidebar routeReveal={{ observedKey: null, pendingKey: null }} />
          </div>
        </SidebarProvider>
      </RegistryContext>,
    ),
  );
  // These atoms follow a server, so only the registry itself can give them a value.
  const nodes = registry as unknown as {
    ensureNode(atom: Atom.Atom<unknown>): { setValue(value: unknown): void };
  };
  const app = stack.move();
  return Object.assign(screen, {
    changeChats: (next: readonly EnvironmentThreadShell[]) =>
      act(() => {
        nodes.ensureNode(environmentThreadShells.visibleThreadShellsAtom).setValue(next);
        // It follows the list above by what a server sends, which these chats do not have.
        nodes.ensureNode(environmentThreadShells.quietThreadShellsAtom).setValue(next);
        for (const one of next) {
          const ref = scopeThreadRef(one.environmentId, one.id);
          nodes.ensureNode(environmentThreadShells.threadShellAtom(ref)).setValue(one);
        }
      }),
    changeWork: (next: readonly PlacedRow[]) =>
      act(() => nodes.ensureNode(placedRowsAtom).setValue(next)),
    [Symbol.asyncDispose]: () => app.disposeAsync(),
  });
}

/** What `openSidebar` gives. */
export type SidebarScreen = Awaited<ReturnType<typeof openSidebar>>;

/** The names of all rows and headings, from top to bottom, without a copy that fades out. */
export const orderOf = (screen: SidebarScreen) =>
  [...screen.container.querySelectorAll("h2, [data-sidebar-row]")]
    .filter((one) => one.closest("[inert]") === null)
    .map((one) => (one.querySelector(".line-clamp-2") ?? one).textContent?.trim());

/** The row whose name begins with these words. */
export const rowOf = (screen: SidebarScreen, title: string): Locator =>
  screen.getByRole("button", { name: new RegExp(`^${title}`) });
