import { expect, it } from "vite-plus/test";

import { entryOfNames, splitImports } from "./split-contracts-imports.ts";

const entries = entryOfNames([
  [
    "auth",
    "export const AuthScope = 1;\nexport interface Session {}\nexport type More = string;\n",
  ],
  ["ids", "const make = 1;\nexport const ThreadId = make, ProjectId = make;\n"],
]);

const split = (text: string) => splitImports("a.ts", text, "@x/contracts", entries);

it("gives each name the entry of its file", () => {
  const before = `// Why.
import { AuthScope, type Session as Signed, ThreadId } from "@x/contracts";
import type { More, ProjectId } from "@x/contracts";
import { other } from "@x/shared";
`;

  expect(split(before)).toEqual({
    missing: [],
    text: `// Why.
import { AuthScope, type Session as Signed } from "@x/contracts/auth";
import { ThreadId } from "@x/contracts/ids";
import type { More } from "@x/contracts/auth";
import type { ProjectId } from "@x/contracts/ids";
import { other } from "@x/shared";
`,
  });
});

it("leaves a name that no entry has where it was, and says which", () => {
  expect(split(`import { Gone, ThreadId } from "@x/contracts";\n`)).toEqual({
    missing: ["Gone"],
    text: `import { Gone } from "@x/contracts";\nimport { ThreadId } from "@x/contracts/ids";\n`,
  });
});
