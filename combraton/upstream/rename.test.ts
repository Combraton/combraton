import { describe, expect, it } from "vite-plus/test";

import { renamePath, renameText } from "./rename.ts";

const inCode = (text: string) => renameText("apps/web/src/a.ts", text);

describe("renameText", () => {
  it.each([
    ["T3 Code", "Combraton"],
    ["client_label=T3+Code+Mobile", "client_label=Combraton+Mobile"],
    ["T3CODE_HOME", "COMBRATON_HOME"],
    ["T3_MCP_URL", "COMBRATON_MCP_URL"],
    ["VITE_T3CODE_PORT", "VITE_COMBRATON_PORT"],
    ['from "@t3tools/shared/net"', 'from "@combraton-base/shared/net"'],
    ["hasT3McpTools", "hasCombratonMcpTools"],
    ["t3McpApp", "combratonMcpApp"],
    ["mcp__t3-code__t3_thread_read", "mcp__combraton__combraton_thread_read"],
    ["npx t3 pair", "npx combraton pair"],
    ["Kör T3 Codes CLI", "Kör Combratons CLI"],
    ["© 2026 T3 Tools Inc · MIT", "© 2026 Combraton · MIT"],
    ["Not affiliated with T3 Tools, Inc. See", "Not affiliated with Combraton. See"],
    ["t3.json", "combraton.json"],
    ["refs/t3/checkpoints", "refs/combraton/checkpoints"],
    ["Turn on T3 Connect", "Turn on Connect"],
    ["https://github.com/pingdotgg/t3code", "https://github.com/combraton/combraton"],
    ["https://app.t3.codes/pair", "https://app.combraton.invalid/pair"],
    ["https://relay.t3.gg", "https://relay.gg.combraton.invalid"],
    [
      String.raw`/app\.t3\.codes\/|x\.t3\.gg/`,
      String.raw`/app\.combraton\.invalid\/|x\.gg\.combraton\.invalid/`,
    ],
    ["/^t3[-_ ]?code$/i", "/^combraton$/i"],
    ['id: "t3-chat",\n  label: "T3 Chat"', 'id: "pink",\n  label: "Pink"'],
    // A tool name may have 64 letters, so what OpenCode puts before it must stay short.
    ["t3-code-${Hex.encode(id)}", "cmbr-${Hex.encode(id)}"],
    ["/^t3-code-/i.test(label)", "/^cmbr-/i.test(label)"],
    ["t3u-${Hex.encode(id)}", "cmbu-${Hex.encode(id)}"],
    ["/^editor_t3_?code_[0-9a-f]{8}$/", "/^editor_combraton_[0-9a-f]{8}$/"],
    // An AppImage runs from a folder with the first six letters of its file name and six more.
    ["/tmp/.mount_T3-Codold123/usr/bin", "/tmp/.mount_Combraold123/usr/bin"],
    [String.raw`/\.mount_T3-[^/]+/`, String.raw`/\.mount_Combra[^/]+/`],
  ])("changes %s", (theirs, ours) => {
    expect(inCode(theirs)).toBe(ours);
    expect(inCode(ours)).toBe(ours);
  });

  it.each([
    ["a word that only holds the letters", "const port3 = at3 + 0x7ft3;"],
    ["a tab and a number", String.raw`"\t3 files"`],
    ["a package of someone else that T3 changed", "@pierre/words@0.2.2-t3.8"],
    ["a name that a binary file asks for", "env: { t3_write_pty: write }"],
    ["the profile that both apps write", "/etc/apparmor.d/t3-chrome-headless-shell"],
    ["a speech library that we download from T3", "github.com/pingdotgg/audio.cpp"],
    ["the release of that library", 'AUDIO_CPP_VERSION = "t3-2026.11.30"'],
    ["the mark inside every key of OpenAI", "/^(sk-)[A-Za-z0-9]{20}T3BlbkFJ/"],
    ["a picture", "data:image/png;base64,iVBORt3/T3+t3="],
  ])("leaves %s", (_, text) => {
    expect(inCode(text)).toBe(text);
  });

  it("keeps the licence, and the folder we stay out of in the code that guards it", () => {
    const guard = 'const T3_DATA_FOLDER = ".t3"; // of T3 Code';

    expect(renameText("LICENSE", "Copyright T3 Tools Inc")).toBe("Copyright T3 Tools Inc");
    expect(renameText("packages/shared/src/t3DataFolder.ts", guard)).toBe(guard);
    expect(renameText("apps/server/src/combraton/testHome.ts", guard)).toBe(guard);
    const others = '["~/.t3", "~/.T3", "~/.t3-old"]; baseDir({ T3CODE_HOME: "/theirs" })';
    expect(renameText("apps/server/src/combraton/dataFolder.test.ts", others)).toBe(others);
    const home = 'environment: { CODEX_HOME: NodePath.join(home, ".t3", "codex") },';
    expect(renameText("apps/server/src/usage/UsageService.test.ts", home)).toBe(home);
    expect(inCode('join(home, ".t3")')).toBe('join(home, ".combraton")');
  });

  it("keeps T3 Code where our own files speak about it", () => {
    const words = "// Never T3 Code's folder, which the T3 team's app owns.";

    expect(renameText("apps/web/src/combraton/AboutCredit.tsx", words)).toBe(words);
    expect(renameText("apps/web/src/combraton/a.ts", "T3CODE_HOME")).toBe("COMBRATON_HOME");
    expect(renameText("CONTRIBUTING.md", words)).toBe(words);
    expect(renameText("ROADMAP.md", words)).toBe(words);
    expect(renameText("CHANGELOG.md", words)).toBe(words);
    expect(renameText(".agents/skills/run-combraton/SKILL.md", "~/.t3")).toBe("~/.t3");
    expect(inCode(words)).not.toContain("T3");
  });

  it("keeps the old name beside ours where we read what an older version wrote", () => {
    const file = "packages/provider-core/src/server/orchestrationInstructions.ts";
    const both = "/^<(?:combraton|t3_code)_instructions>In (?:Combraton|T3 Code) through/";

    expect(renameText(file, both)).toBe(both);
    expect(renameText(file, "<t3_code_instructions> T3 Code")).toBe(
      "<combraton_instructions> Combraton",
    );
  });

  it("leaves T3's note about its own fork of a package alone", () => {
    const note = "`fork/t3-words` of github.com/pingdotgg/pierre, `t3-fork.json`";
    expect(renameText("apps/web/deps/README.md", note)).toBe(note);
  });

  it("leaves its own rules alone, which must know T3's names", () => {
    const rule = "{ find: /@t3tools/g }";
    expect(renameText("combraton/upstream/rules.ts", rule)).toBe(rule);
  });

  it("changes only the names of packages in our own folder", () => {
    expect(renameText("combraton/a.ts", 'import "@t3tools/contracts"; // T3 Code')).toBe(
      'import "@combraton-base/contracts"; // T3 Code',
    );
  });
});

it("renames paths, apart from those of an exception", () => {
  expect(renamePath("apps/server/src/t3Mcp.ts")).toBe("apps/server/src/combratonMcp.ts");
  expect(renamePath("packages/shared/src/t3DataFolder.ts")).toBe(
    "packages/shared/src/t3DataFolder.ts",
  );
});
