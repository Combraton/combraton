import { ThreadId, TurnItemId, type OrchestrationV2TurnItem } from "@combraton-base/contracts";
import { describe, expect, it } from "@effect/vitest";
import * as DateTime from "effect/DateTime";

import {
  boundFileChangeForStorage,
  projectTurnItemForWire,
} from "../orchestration-v2/WireProjection.ts";

type Edit = Extract<OrchestrationV2TurnItem, { readonly type: "file_change" }>;

const at = DateTime.makeUnsafe("2026-12-24T10:00:00.000Z");
const edit = (more: Partial<Edit>): Edit => ({
  id: TurnItemId.make("item-1"),
  threadId: ThreadId.make("chat-1"),
  runId: null,
  nodeId: null,
  providerThreadId: null,
  providerTurnId: null,
  nativeItemRef: null,
  parentItemId: null,
  ordinal: 1,
  status: "completed",
  title: null,
  startedAt: at,
  completedAt: at,
  updatedAt: at,
  type: "file_change",
  fileName: "src/queue.ts",
  ...more,
});
const newFile = (lines: number) =>
  `diff --git a/src/queue.ts b/src/queue.ts\nnew file mode 100644\n--- /dev/null\n+++ b/src/queue.ts\n@@ -0,0 +1,${lines} @@\n${"+a line of the new file\n".repeat(lines)}`;

describe("how many lines an edit put in and took out", () => {
  it("reaches the page, also for a new file, although its text does not", () => {
    const sent = projectTurnItemForWire(edit({ operation: "create", diffStr: newFile(3) }));
    expect(sent).toMatchObject({ additions: 3, deletions: 0 });
    expect(sent).not.toHaveProperty("diffStr");
  });

  it("is counted before a long text is cut to be saved", () => {
    const saved = boundFileChangeForStorage(edit({ diffStr: newFile(9000) }));
    expect(saved).toMatchObject({ additions: 9000, deletions: 0 });
    // One that was cut before anybody counted says nothing, and not too little.
    const { additions: _, deletions: _deletions, ...old } = saved as Edit;
    expect(projectTurnItemForWire(old)).not.toHaveProperty("additions");
  });

  it("is what the agent says, where it says it, and nothing where nobody knows", () => {
    const told = edit({ additions: 7, deletions: 2, diffStr: newFile(3) });
    expect(projectTurnItemForWire(told)).toMatchObject({ additions: 7, deletions: 2 });
    const unknown = projectTurnItemForWire(edit({ diffStr: "The file has been updated." }));
    expect(unknown).not.toHaveProperty("additions");
    const failed = projectTurnItemForWire(edit({ status: "failed", diffStr: newFile(3) }));
    expect(failed).not.toHaveProperty("additions");
  });
});
