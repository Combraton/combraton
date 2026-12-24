import { ThreadId } from "@combraton-base/contracts";
import { Chats } from "@combraton/server";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import { layerChats } from "./chats.ts";

const turns: Readonly<Record<string, readonly string[]>> = {
  "at work": ["completed", "running"],
  "in the queue": ["interrupted", "queued"],
  waiting: ["waiting"],
  through: ["completed", "failed", "interrupted", "cancelled", "rolled_back"],
  new: [],
};

/** The chats above, one that was deleted, and one that nobody can read. */
const threads = {
  getThreadShell: (id: ThreadId) =>
    id === "broken"
      ? Effect.fail("The disk is full.")
      : Effect.succeed(id in turns ? { deletedAt: null } : null),
  getThreadRecords: (id: ThreadId) =>
    Effect.succeed({ runs: turns[id]?.map((status, ordinal) => ({ status, ordinal })) }),
};

it.effect.each([
  ["at work", true],
  ["in the queue", true],
  ["waiting", true],
  ["through", false],
  ["new", false],
  ["deleted", false],
  ["broken", true],
] as const)("a chat that is %s: at work is %s", ([id, isAtWork]) =>
  Effect.gen(function* () {
    expect(yield* (yield* Chats).isAtWork(id)).toBe(isAtWork);
  }).pipe(
    Effect.provide(layerChats),
    // Only these two are asked.
    Effect.provideService(ThreadManagement.ThreadManagementService, threads as never),
  ),
);
