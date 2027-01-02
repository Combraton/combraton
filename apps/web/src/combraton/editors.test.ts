import type { RemoteOpenResolution } from "../remoteOpen";
import { describe, expect, it } from "vite-plus/test";

import { editorsOf, noEditorsOf } from "./editors";

const here: RemoteOpenResolution = { state: { mode: "local-exec" }, isResolved: true };
const where = { kind: "run", runId: "run-1" } as const;

const asked = (change: Partial<Parameters<typeof editorsOf>[0]> = {}) => {
  const sent: unknown[] = [];
  const kept: unknown[] = [];
  const editors = editorsOf({
    resolution: here,
    isAllowed: true,
    available: ["vscode", "file-manager"],
    chosen: "vscode",
    platform: "MacIntel",
    choose: (id) => void kept.push(id),
    ask: async (input) => {
      sent.push(input);
      return {};
    },
    ...change,
  });
  return { editors, sent, kept };
};

describe("the programs that show a file", () => {
  it("are those of this computer, by the names a person knows", () => {
    const { editors, kept } = asked();
    expect(editors?.ready).toEqual([
      { id: "vscode", name: "VS Code" },
      { id: "file-manager", name: "Finder" },
    ]);
    expect(editors?.chosen).toBe("vscode");
    editors?.choose("file-manager");
    // The page can only hand back an id of the list.
    editors?.choose("rm");
    expect(kept).toEqual(["file-manager"]);
  });

  it("get the file with its line, and a folder without a path", async () => {
    const { editors, sent } = asked();
    await editors?.open({ where, path: "src/login.ts", line: 7 });
    await editors?.open({ where, path: "src/login.ts", line: null, program: "file-manager" });
    await editors?.openFolder({ where });
    expect(sent).toEqual([
      { where, path: "src/login.ts", line: 7, editor: "vscode" },
      { where, path: "src/login.ts", line: null, editor: "file-manager" },
      { where, path: null, line: null, editor: "vscode" },
    ]);
  });

  it.each<[string, Partial<Parameters<typeof editorsOf>[0]>]>([
    [
      "on another computer",
      { resolution: { state: { mode: "remote-unavailable" }, isResolved: true } },
    ],
    [
      "on one that is reached over SSH",
      {
        resolution: {
          state: { mode: "remote-links", host: { kind: "ssh-alias", host: "box" } },
          isResolved: true,
        },
      },
    ],
    // The app says "local-exec" for as long as it does not know.
    ["while nobody knows where the server is", { resolution: { ...here, isResolved: false } }],
    ["without the right to change anything", { isAllowed: false }],
    ["when no program was found", { available: [], chosen: null }],
  ])("there are none %s", (_, change) => {
    expect(asked(change).editors).toBeNull();
  });

  it("are missing for a reason that the person can be told", () => {
    const now = { resolution: here, isAllowed: true, isKnown: true };
    const away = { state: { mode: "remote-unavailable" }, isResolved: true } as const;
    expect(noEditorsOf(now)).toBe("noneFound");
    expect(noEditorsOf({ ...now, isAllowed: false })).toBe("notAllowed");
    expect(noEditorsOf({ ...now, isAllowed: false, resolution: away })).toBe("away");
    expect(noEditorsOf({ ...now, isKnown: false })).toBe("notKnown");
    expect(noEditorsOf({ ...now, resolution: { ...here, isResolved: false } })).toBe("notKnown");
  });
});
