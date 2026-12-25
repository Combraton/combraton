// A message about a workflow: the system's for a person whose window is not in front, the app's
// small one for a person on another page. It speaks for the run, so the app's own messages for
// chats say nothing about the chats of its steps that are at work.
import { type About, watchUnsaved, wordsForMany, wordsInApp } from "@combraton/web";
import { Atom, type AtomRegistry } from "effect/reactivity";

import { toastManager } from "../components/ui/toast";
import { getClientSettings } from "../hooks/useSettings";
import type { AppRouter } from "../router";
import { environmentPresentations } from "../state/presentation";
import { primaryEnvironmentIdAtom } from "../state/primaryEnvironment";
import { environmentProjects } from "../state/projects";
import {
  hasDesktopNotifications,
  hasNotificationSound,
  playNotificationSound,
} from "../threadNotifications";
import { useThreadPopoutStore } from "../threadPopoutStore";
import { placedRowsAtom } from "./allWork";
import { type NoticeBoard, noticeBoard, type OpenedWork } from "./noticeBoard";
import { noticePlace } from "./noticePlace";
import type { Words } from "./noticeQueue";
import type { PlacedRow } from "./sidebarRows";
import { countReporter, unsavedReporter, workCounts } from "./waitingNoticesCounts";
import { whereThePersonIs } from "./waitingNoticesWhere";
import type { WorkSearch } from "./workAddress";

// It changes also when a server comes or goes, which changes no row.
const countsAtom = Atom.make((get) => {
  const servers = [...get(environmentPresentations.presentationsAtom)];
  const connected = servers.filter(([, { connection }]) => connection.phase === "connected");
  return workCounts(get(placedRowsAtom), {
    own: get(primaryEnvironmentIdAtom),
    connected: new Set(connected.map(([environmentId]) => environmentId)),
  });
}).pipe(Atom.withLabel("combraton:work-counts"));

function sound() {
  if (!hasNotificationSound(getClientSettings().notificationMode)) return;
  void playNotificationSound("input", () =>
    hasNotificationSound(getClientSettings().notificationMode),
  );
}

// Where a message leads: to what waits, to the end, to the path that stopped, or to the drawing.
function placeFor(about: About, { requests, pausedRunIds }: PlacedRow["row"]): WorkSearch {
  if (about === "finished") return { page: "receipt" };
  if (requests > 0) return { page: "needsYou" };
  return about === "paused" ? { run: pausedRunIds.at(-1) } : {};
}

const open = (router: AppRouter, { environmentId, row }: PlacedRow, about: About) =>
  void router.navigate({
    to: "/work/$environmentId/$workId",
    params: { environmentId, workId: row.workId },
    search: placeFor(about, row),
  });

function showSystem(router: AppRouter, placed: PlacedRow, { about, title, body, tag }: Words) {
  if (!hasDesktopNotifications(getClientSettings().notificationMode)) return null;
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return null;
  try {
    const notification = new Notification(title, { body, tag, silent: true });
    notification.addEventListener("click", () => {
      notification.close();
      window.focus();
      void window.desktopBridge?.revealWindow().catch(() => undefined);
      open(router, placed, about);
    });
    return notification;
  } catch {
    // Some browsers offer notifications and refuse to show them.
    return null;
  }
}

// Its time runs only while the window is in front, so that nobody misses it.
const goesByItself = { timeout: 0, data: { hideCopyButton: true, dismissAfterVisibleMs: 5000 } };

// Not green: only a check that passed is, and the end says nothing of that.
const typeOf = (about: About) => (about === "finished" || about === "drawn" ? "info" : "warning");

function showInApp(router: AppRouter, placed: PlacedRow, { about }: Words, gone: () => void) {
  if (!getClientSettings().inAppNotificationsEnabled) return null;
  const { title, button } = wordsInApp(about, placed.row);
  const id: ReturnType<typeof toastManager.add> = toastManager.add({
    ...goesByItself,
    onClose: gone,
    type: typeOf(about),
    title,
    actionProps: {
      children: button,
      onClick: () => {
        toastManager.close(id);
        open(router, placed, about);
      },
    },
  });
  return { close: () => toastManager.close(id) };
}

function showMany(about: About, rows: readonly PlacedRow["row"][], gone: () => void) {
  if (!getClientSettings().inAppNotificationsEnabled) return null;
  const { title, names } = wordsForMany(about, rows);
  const id = toastManager.add({
    ...goesByItself,
    onClose: gone,
    type: typeOf(about),
    title,
    description: names,
  });
  return { close: () => toastManager.close(id) };
}

// What one window has shown to the person takes the messages about it out of the others.
function otherWindows() {
  const channel = new BroadcastChannel("combraton:opened-work");
  return {
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- BroadcastChannel is scoped to the origin
    opened: (work: OpenedWork) => channel.postMessage(work),
    follow: ({ openedElsewhere }: NoticeBoard) => {
      channel.addEventListener("message", ({ data }: MessageEvent<OpenedWork>) =>
        openedElsewhere(data),
      );
    },
    stop: () => channel.close(),
  };
}

/** Watches all work and tells the person what newly came about, where they are. */
export function startWaitingNotices(
  registry: AtomRegistry.AtomRegistry,
  router: AppRouter,
): () => void {
  const where = () => {
    const page = router.state.matches.at(-1)?.params ?? {};
    return whereThePersonIs(document, page, useThreadPopoutStore.getState().popouts);
  };
  const others = otherWindows();
  const board = noticeBoard({
    where,
    hasPlace: noticePlace.isThere,
    system: (placed, words) => showSystem(router, placed, words),
    app: (placed, words, gone) => showInApp(router, placed, words, gone),
    many: showMany,
    sound,
    opened: others.opened,
    projectName: ({ environmentId, row }) =>
      registry
        .get(environmentProjects.projectsAtom)
        .find((one) => one.environmentId === environmentId && one.id === row.projectId)?.title ??
      null,
  });
  others.follow(board);
  const stopRows = registry.subscribe(placedRowsAtom, (rows) => rows.forEach(board.look), {
    immediate: true,
  });
  const stopRoute = router.subscribe("onResolved", board.arrive);
  window.addEventListener("focus", board.arrive);
  const stopPlace = noticePlace.follow((isThere) => (isThere ? board.arrive() : board.placeGone()));
  const report = countReporter(window.combratonDesktop);
  const stopCounts = registry.subscribe(countsAtom, report, { immediate: true });
  const stopUnsaved = watchUnsaved(unsavedReporter(window.combratonDesktop));
  return () => {
    stopRows();
    stopRoute();
    window.removeEventListener("focus", board.arrive);
    stopPlace();
    others.stop();
    stopCounts();
    stopUnsaved();
  };
}
