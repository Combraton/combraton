// The parts of a sidebar row that only the app can fill: the clock, the computer, a chat's agent.
import type { EnvironmentId } from "@combraton-base/contracts";
import { FinishedWord, SideLine, StateWord, timeWords, workLook } from "@combraton/web";
import { T } from "gt-react";
import type { ReactNode } from "react";

import { ProviderInstanceIcon, providerTextColor } from "../components/chat/ProviderInstanceIcon";
import type { SidebarProviderEntry } from "../components/sidebar/SidebarThreadRow";
import { useNowMinute } from "../hooks/useNowMinute";
import { useEnvironmentIdentities, usePrimaryEnvironmentId } from "../state/environments";
import type { SidebarThreadSummary } from "../types";
import { chatWaits } from "./projectRows";

// Upstream's files may import from this folder only, so they get these from here.
export { EarlierRows, SideHeading, sideNameLook, sideRowLook } from "@combraton/web";

/** How long ago something was. It keeps itself up to date. */
export function SideTime({ at }: { readonly at: string | null }) {
  const now = useNowMinute();
  return at === null ? null : timeWords(at, Date.parse(`${now}:00.000Z`));
}

/** The name of a computer that is not this one, or `null` for this one. */
export function useComputerName(environmentId: EnvironmentId): string | null {
  const own = usePrimaryEnvironmentId();
  const known = useEnvironmentIdentities();
  if (own === null || own === environmentId) return null;
  return known.find((one) => one.environmentId === environmentId)?.label ?? null;
}

/** The sign of a chat's agent in a small tinted square. Its name stands in the line below. */
export function ChatSign({ agent }: { readonly agent: SidebarProviderEntry | null }) {
  if (agent === null) return <span aria-hidden className="size-4.5 rounded-sm bg-muted" />;
  const { className, style } = providerTextColor(agent.driverKind);
  return (
    <span
      aria-hidden
      className={`flex size-4.5 items-center justify-center rounded-sm bg-current/12 ${className ?? ""}`}
      style={style}
    >
      <ProviderInstanceIcon
        driverKind={agent.driverKind}
        displayName=""
        acpRegistryAgentId={agent.acpRegistryAgentId}
        acpRegistryIconUrl={agent.acpRegistryIconUrl}
        iconClassName="size-3"
      />
    </span>
  );
}

interface ChatStateProps {
  readonly thread: SidebarThreadSummary;
  /** The app's own word with its colour, for all it knows of a chat besides "finished". */
  readonly appWord: ReactNode;
  /** Whether it finished and the person has not looked yet. */
  readonly isUnread: boolean;
}

// The words for what waits are the same everywhere. For the rest the app knows more than we do.
function ChatState({ thread, appWord, isUnread }: ChatStateProps) {
  if (chatWaits(thread)) return <StateWord {...workLook("needsYou")} />;
  if (appWord !== null) return appWord;
  const { latestRun } = thread;
  if (latestRun === null) return null;
  if (latestRun.status === "interrupted" || latestRun.status === "cancelled")
    return (
      <span className="whitespace-nowrap">
        <T>Stopped</T>
      </span>
    );
  return <FinishedWord isNew={isUnread} />;
}

/** The second line of a chat's row: its state, its agent, and where it is when no heading says it. */
export function ChatLine({
  agent,
  place,
  children,
  ...state
}: ChatStateProps & {
  readonly agent: SidebarProviderEntry | null;
  readonly place: string | null;
  readonly children: ReactNode;
}) {
  const computer = useComputerName(state.thread.environmentId);
  return (
    <SideLine
      state={<ChatState {...state} />}
      words={[agent?.displayName ?? null, place, computer]}
    >
      {children}
    </SideLine>
  );
}
