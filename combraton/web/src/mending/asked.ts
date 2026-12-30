// What the person asked an agent to propose, by the work, until it has answered. It stays while they
// look at another step.
import type { AgentId } from "@combraton/drawing";
import { useSyncExternalStore } from "react";

import { newQuestionId } from "../ask/question-id.ts";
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

// The questions that went out and did not surely arrive.
const tried = new WeakMap<Server, Map<string, string>>();

/**
 * The id for a question about this problem. After a failure the same one goes again, so that the server
 * writes it only once, whether it had arrived or not.
 */
export function questionFor(server: Server, workId: string, about: string): string {
  const ids = tried.get(server) ?? new Map<string, string>();
  tried.set(server, ids);
  const key = `${workId} ${about}`;
  const id = ids.get(key) ?? newQuestionId();
  ids.set(key, id);
  return id;
}

/** Keeps the question of a work on this server, or takes it away with `null`. */
export function setAsked(server: Server, workId: string, asked: Asked | null): void {
  // It arrived, so the next one about the same problem is a new one.
  if (asked !== null) tried.get(server)?.delete(`${workId} ${asked.about}`);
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
