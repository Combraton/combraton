import type { ProjectWork } from "../src/views/index.ts";

/** A full example of a piece of work on the page of its project. */
export const projectWork: ProjectWork = {
  workId: "work-1",
  goal: "Mend it",
  workflow: null,
  runs: [
    {
      path: "first",
      startedAt: "2026-12-24T10:00:00.000Z",
      workflow: {
        steps: [
          { id: "fix", kind: "agent", after: [] },
          { id: "review", kind: "review", after: ["fix"] },
        ],
        loops: [{ from: "review", backTo: "fix" }],
      },
      steps: [{ stepId: "fix", state: "done", proved: false, reused: false, startedAt: null }],
    },
  ],
  merged: true,
  changesFiles: true,
  checks: 1,
  proved: [{ name: "Tests", command: "npm test" }],
  result: "Mended it",
  given: [
    {
      workId: "work-0",
      memoryId: "memory-1",
      kind: "finding",
      isPersons: false,
      text: "It is red",
    },
  ],
};
