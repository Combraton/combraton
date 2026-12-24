// A system message about a workflow, for a person whose window is not in front. It speaks for the
// run, so the app's own messages for chats say nothing about the chats of its steps.
import type { AtomRegistry } from "effect/reactivity";

import { getClientSettings } from "../hooks/useSettings";
import type { AppRouter } from "../router";
import {
  hasDesktopNotifications,
  hasNotificationSound,
  playNotificationSound,
} from "../threadNotifications";
import { placedRowsAtom } from "./allWork";
import { noticeBoard, type Words } from "./noticeBoard";
import type { PlacedRow } from "./sidebarRows";

const inFront = () => document.visibilityState === "visible" && document.hasFocus();

function sound() {
  if (!hasNotificationSound(getClientSettings().notificationMode)) return;
  void playNotificationSound("input", () =>
    hasNotificationSound(getClientSettings().notificationMode),
  );
}

function show(router: AppRouter, placed: PlacedRow, { title, body, tag }: Words) {
  if (!hasDesktopNotifications(getClientSettings().notificationMode)) return null;
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return null;
  const { environmentId, row } = placed;
  try {
    const notification = new Notification(title, { body, tag, silent: true });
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
    return notification;
  } catch {
    // Some browsers offer notifications and refuse to show them.
    return null;
  }
}

/** Watches all work and tells the person who looks elsewhere what newly came about. */
export function startWaitingNotices(
  registry: AtomRegistry.AtomRegistry,
  router: AppRouter,
): () => void {
  const look = noticeBoard((placed, words) => {
    if (inFront()) return null;
    sound();
    return show(router, placed, words);
  });
  return registry.subscribe(placedRowsAtom, (rows) => rows.forEach(look), { immediate: true });
}
