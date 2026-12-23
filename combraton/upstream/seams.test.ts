import { describe, expect, it } from "vite-plus/test";

import { leftOutBy, readSeams } from "./seams.ts";

const page = `# Seams

## Left out

| Path                   | Why              |
| ---------------------- | ---------------- |
| \`apps/mobile/\`         | T3's phone app.  |
| \`scripts/mobile-*\`     | For that app.    |
| \`skills/test-t3-app/\`  | Ours is another. |
| \`.github/workflows/\`   | Theirs.          |

## Changed

| Path                          | Why      | How to redo it after an update |
| ----------------------------- | -------- | ------------------------------ |
| \`.github/workflows/ours.yml\` | Ours \\| . | Keep it.                       |
`;

it("reads both tables", () => {
  const { leftOut, changed } = readSeams(page);

  expect(leftOut).toHaveLength(4);
  expect(changed).toEqual([
    { path: ".github/workflows/ours.yml", why: "Ours \\| .", redo: "Keep it." },
  ]);
});

describe("leftOutBy", () => {
  const rowFor = leftOutBy(readSeams(page));

  it.each([
    ["apps/mobile/src/App.tsx", "apps/mobile/"],
    ["scripts/mobile-e2e.ts", "scripts/mobile-*"],
    ["scripts/mobile-audit/diff.ts", "scripts/mobile-*"],
    [".github/workflows/new.yml", ".github/workflows/"],
  ])("leaves out %s", (path, row) => {
    expect(rowFor(path)).toBe(row);
  });

  it.each(["apps/mobile-web/App.tsx", "scripts/lib/mobile-e2e.ts", ".github/workflows/ours.yml"])(
    "keeps %s",
    (path) => {
      expect(rowFor(path)).toBeUndefined();
    },
  );

  it("knows a file by T3's name for it and by ours", () => {
    expect(rowFor("skills/test-t3-app/SKILL.md")).toBe("skills/test-t3-app/");
    expect(rowFor("skills/test-combraton-app/SKILL.md")).toBe("skills/test-t3-app/");
  });
});
