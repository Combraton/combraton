import { assert, it } from "@effect/vitest";
import {
  EnvironmentId,
  type OrchestrationV2ThreadShell,
  ThreadId,
} from "@combraton-base/contracts";
import { hostedThreadLink } from "@combraton-base/shared/threadLinks";
import * as Effect from "effect/Effect";

import type * as McpInvocationContext from "../mcp/McpInvocationContext.ts";
import { threadNotFound } from "../mcp/threadAccess.ts";

const environmentId = EnvironmentId.make("env-1");
const threadId = ThreadId.make("thread-1");
const address = "http://localhost:4773";

// An outside MCP client, which gets links to the address it reached this server at.
const scope = {
  environmentId,
  thread: undefined,
  client: { hostedAppUrl: address },
} as unknown as McpInvocationContext.McpInvocationScope;

const threads = {
  getThreadShell: (id: ThreadId) =>
    Effect.succeed(
      id === threadId ? ({ deletedAt: null } as unknown as OrchestrationV2ThreadShell) : null,
    ),
};

const messageFor = (given: string) =>
  threadNotFound(threads, scope, ThreadId.make(given), "Thread was not found.").pipe(
    Effect.flip,
    Effect.map((failure) => failure.message),
  );

it.effect("says which thread id to pass for a link to this server", () =>
  Effect.gen(function* () {
    const link = hostedThreadLink({ environmentId, threadId }, address);
    for (const given of [link, `[Login](${link})`]) {
      assert.equal(
        yield* messageFor(given),
        `\`${given}\` is a thread link, not a thread id. Pass \`thread-1\` instead.`,
      );
    }
  }),
);

it.effect("takes a link to another server for an unknown id", () =>
  Effect.gen(function* () {
    const elsewhere = hostedThreadLink({ environmentId, threadId }, "http://localhost:5000");
    assert.notInclude(yield* messageFor(elsewhere), "is a thread link");
  }),
);
