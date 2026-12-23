import { describe, expect, it } from "vite-plus/test";

import { renameText } from "./rename.ts";
import { contextsIn, movedKeys, moveKeys } from "./translations.ts";

const rename = (text: string) => renameText("apps/web/src/i18n/translations/en.json", text);

// Real texts of T3. The keys, old and new, are the ones that T3's own translation tool makes.
const MESSAGE = '[["organization"], " manages T3 Code updates."]';
const SCREEN =
  '["Get one with ", { "t": "code", "i": 1, "c": "t3 auth pairing create" }, " on this machine."]';
const CONTEXT = "noun, the T3 Code server";

describe("movedKeys", () => {
  it.each([
    ["a message", "1c0b60942485e277", MESSAGE, "2462528705c59f4b"],
    ["a piece of a screen", "11575734a6794eea", SCREEN, "d57ca4362b33f605"],
    ["a text whose context has the name", "b83f5703f97a76a1", '"server"', "5770799bc4ebeecc"],
  ])("moves the key of %s", (_, key, text, moved) => {
    const english = `{ "${key}": ${text} }`;

    expect([...movedKeys(english, [CONTEXT], rename)]).toEqual([[key, moved]]);
  });

  it("stops when it cannot tell how a key was made", () => {
    expect(() => movedKeys('{ "0000000000000000": "T3 Code" }', [], rename)).toThrow(
      "Cannot tell how the key 0000000000000000 was made",
    );
  });
});

describe("moveKeys", () => {
  it("changes keys only, and keeps the first of two texts that are now the same", () => {
    const catalog = '{\n  "aa": "Verbinden",\n  "bb": [\n    "aa"\n  ],\n  "cc": "Connect"\n}\n';
    const moved = new Map([
      ["aa", "dd"],
      ["cc", "dd"],
    ]);

    expect(moveKeys(catalog, moved)).toBe('{\n  "dd": "Verbinden",\n  "bb": [\n    "aa"\n  ]\n}\n');
  });
});

it("finds contexts in code", () => {
  const code = 't("Open", { context: "verb" }); <T context="noun">Open</T>';

  expect(contextsIn(code)).toEqual(["verb", "noun"]);
});
