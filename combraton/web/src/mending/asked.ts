// What the person asked an agent to propose, by the work, until it has answered. It stays while they
// look at another step.
import type { AgentId } from "@combraton/drawing";
import { useSyncExternalStore } from "react";

import type { Calls } from "../calls.ts";

/** One question for a proposal. */
interface Asked {
  /** The problem that it is about, by its key. */
  readonly about: string;
  readonly agent: AgentId;
  /** The newest turn in the chat of the workflow then, so that a later one is known as the answer. */
  readonly turnBefore: string | null;
}

type Server = Calls["askWorkflow"];

const servers = new WeakMap<Server, Map<string, Asked>>();
const told = new Set<() => void>();

/** Keeps the question of a work on this server, or takes it away with `null`. */
export function setAsked(server: Server, workId: string, asked: Asked | null): void {
  const works = servers.get(server) ?? new Map<string, Asked>();
  servers.set(server, works);
  if (asked === null) works.delete(workId);
  else works.set(workId, asked);
  for (const tell of told) tell();
}

const listen = (tell: () => void) => {
  told.add(tell);
  return () => void told.delete(tell);
};

/** The question of this work that is not answered with a proposal yet, or `null`. */
export const useAsked = (server: Server, workId: string): Asked | null =>
  useSyncExternalStore(
    listen,
    () => servers.get(server)?.get(workId) ?? null,
    () => null,
  );
