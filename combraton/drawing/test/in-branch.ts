// What a branch with the changes of a run would hold, for the test of the wire.

/** One changed file, nothing proved, and nothing kept yet. */
export const inBranch = {
  state: "state-1",
  branch: "combraton/mend-it",
  isKept: false,
  unsigned: false,
  files: [{ path: "a.ts", how: "changed", patch: null }],
  notProved: [],
  uncommitted: ["a.ts"],
  leftOut: true,
  after: "First",
  by: "A Person <person@example.com>",
  message: null,
  hide: { folders: ["/Users/a-person"], chats: ["Login"], chatSteps: [] },
} as const;
