// A system message when a workflow needs the person and the window is not in front. Questions and
// permissions of a step's chat are told by the app's own messages for chats.
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import { resolveThreadRequest } from "@combraton-base/client-runtime/state/thread-status";
import { ThreadId } from "@combraton-base/contracts";
import { noticeFor, type Seen, seenOf } from "@combraton/web";
import type { AtomRegistry } from "effect/reactivity";

import { getClientSettings } from "../hooks/useSettings";
import type { AppRouter } from "../router";
import { environmentThreadShells } from "../state/threads";
import {
  hasDesktopNotifications,
  hasNotificationSound,
  playNotificationSound,
} from "../threadNotifications";
import { placedRowsAtom } from "./allWork";
import type { PlacedRow } from "./sidebarRows";

const inFront = () => document.visibilityState === "visible" && document.hasFocus();

// The app announces a request of a chat itself, so a row that holds one says nothing more.
function chatAsks(registry: AtomRegistry.AtomRegistry, { environmentId, row }: PlacedRow) {
  return row.chats.some(({ chatId }) => {
    const ref = scopeThreadRef(environmentId, ThreadId.make(chatId));
    const shell = registry.get(environmentThreadShells.threadShellAtom(ref));
    return shell !== null && resolveThreadRequest(shell) !== null;
  });
}

function show(router: AppRouter, placed: PlacedRow, title: string, body: string) {
  const { notificationMode: mode } = getClientSettings();
  if (hasNotificationSound(mode)) {
    void playNotificationSound("input", () =>
      hasNotificationSound(getClientSettings().notificationMode),
    );
  }
  if (!hasDesktopNotifications(mode) || typeof Notification === "undefined") return;
  if (Notification.permission !== "granted") return;
  const { environmentId, row } = placed;
  try {
    const notification = new Notification(title, { body, tag: row.workId, silent: true });
    notification.addEventListener("click", () => {
      notification.close();
      window.focus();
      void window.desktopBridge?.revealWindow().catch(() => undefined);
      void router.navigate({
        to: "/work/$environmentId/$workId",
        params: { environmentId, workId: row.workId },
        search: row.requests > 0 ? { page: "needsYou" } : {},
      });
    });
  } catch {
    // Some browsers offer notifications and refuse to show them.
  }
}

/** Watches all work and tells the person who looks elsewhere what newly waits for them. */
export function startWaitingNotices(
  registry: AtomRegistry.AtomRegistry,
  router: AppRouter,
): () => void {
  const seen = new Map<string, Seen>();
  return registry.subscribe(
    placedRowsAtom,
    (placed) => {
      for (const one of placed) {
        const key = `${one.environmentId}:${one.row.workId}`;
        const notice = noticeFor(seen.get(key), one.row);
        seen.set(key, seenOf(one.row));
        if (notice === null || inFront() || chatAsks(registry, one)) continue;
        show(router, one, notice.title, notice.body);
      }
    },
    { immediate: true },
  );
}
