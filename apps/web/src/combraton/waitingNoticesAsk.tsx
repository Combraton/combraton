// The one line at a run that offers the system's message for when it needs the person. It is asked
// once, and the answer is remembered for this browser or app.
// oxlint-disable combraton/no-untranslated-copy -- words on screen are plain English, as on our screens
import { EnvironmentId } from "@combraton-base/contracts";
import type { WorkState } from "@combraton/drawing/views";
import * as Schema from "effect/Schema";
import { type ReactNode, useId, useState } from "react";

import { Button } from "../components/ui/button";
import { useLocalStorage } from "../hooks/useLocalStorage";
import {
  getClientSettings,
  updateClientSettings,
  useClientSettings,
  useClientSettingsHydrationStatus,
} from "../hooks/useSettings";
import { cn } from "../lib/utils";
import { hasDesktopNotifications, hasNotificationSound } from "../threadNotifications";
import { COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS } from "../workspaceTitlebar";
import { useWorkRows } from "./allWork";

const ANSWERED_KEY = "combraton:tell-me-answered";

const browserSaysNo =
  "Your browser does not allow it. Allow it in the browser's settings for this page, then turn it on in Settings, General.";
const macMayHaveSaidNo =
  "If no message appeared, allow Combraton in System Settings, Notifications.";

// A run works or waits for the person. A drawing that never ran, or a run that is over, asks nothing.
const isUnderWay = (state: WorkState | undefined) =>
  state === "running" || state === "needsYou" || state === "paused";

/**
 * Turns on the setting for the system's messages. `answered` is called once the system's own
 * question has a yes or a no; closing it is neither. `say` gets what is left for the person to do.
 */
async function turnOn(answered: () => void, say: (note: string | null) => void): Promise<void> {
  const permission = await Notification.requestPermission().catch(() => "denied" as const);
  if (permission === "default") return;
  answered();
  if (permission !== "granted") return say(browserSaysNo);
  const { notificationMode } = getClientSettings();
  void updateClientSettings({
    notificationMode: hasNotificationSound(notificationMode)
      ? "notifications-and-sound"
      : "notifications",
  });
  if (!window.desktopBridge) return say(null);
  // The app's page is always allowed. macOS asks at the first message, and tells the page nothing
  // when the answer is no, so the line stays until the message is seen to show.
  say(macMayHaveSaidNo);
  const first = new Notification("Combraton", {
    body: "You will be told here when a workflow needs you.",
    silent: true,
  });
  first.addEventListener("show", () => say(null));
}

const Line = ({ children }: { readonly children: ReactNode }) => (
  <div
    role="status"
    className={cn(
      "flex shrink-0 flex-wrap items-center gap-2 border-b bg-card px-3 py-1.5 text-sm text-card-foreground",
      COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS,
    )}
  >
    {children}
  </div>
);

/** The question for one piece of work in `state`, and what came of saying yes. */
export function TellMe({ state }: { readonly state: WorkState | undefined }) {
  const [answered, setAnswered] = useLocalStorage(ANSWERED_KEY, false, Schema.Boolean);
  const mode = useClientSettings((settings) => settings.notificationMode);
  const loaded = useClientSettingsHydrationStatus() === "ready";
  const [note, setNote] = useState<string | null>(null);
  const question = useId();
  if (note !== null) {
    return (
      <Line>
        <p className="min-w-0 flex-1">{note}</p>
        <Button size="xs" variant="ghost" onClick={() => setNote(null)}>
          Close
        </Button>
      </Line>
    );
  }
  const canTell = typeof Notification !== "undefined" && window.isSecureContext;
  if (answered || !loaded || !canTell || !isUnderWay(state) || hasDesktopNotifications(mode)) {
    return null;
  }
  return (
    <Line>
      <p id={question} className="min-w-0">
        Tell me when it needs me
      </p>
      <Button
        size="xs"
        aria-describedby={question}
        onClick={() => void turnOn(() => setAnswered(true), setNote)}
      >
        Yes
      </Button>
      <Button
        size="xs"
        variant="ghost"
        aria-describedby={question}
        onClick={() => setAnswered(true)}
      >
        No
      </Button>
    </Line>
  );
}

/** The question at the run of one piece of work, on its page. */
export function TellMeLine({
  environmentId,
  workId,
}: {
  readonly environmentId: string;
  readonly workId: string;
}) {
  const rows = useWorkRows(EnvironmentId.make(environmentId));
  return <TellMe key={workId} state={rows.find((row) => row.workId === workId)?.state} />;
}
