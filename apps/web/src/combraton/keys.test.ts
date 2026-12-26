import { COMBRATON_KEYBINDINGS } from "@combraton-base/contracts";
import {
  compileResolvedKeybindingsConfig,
  DEFAULT_KEYBINDINGS,
  DEFAULT_RESOLVED_KEYBINDINGS,
} from "@combraton-base/shared/keybindings";
import { keyNames, type KeyPlace } from "@combraton/drawing/keys";
import { describe, expect, it } from "vite-plus/test";

import { resolveShortcutCommand } from "../keybindings";
import { keysFrom } from "./keys";

const mac = "MacIntel";
const linux = "Linux x86_64";
const everywhere: readonly KeyPlace[] = ["workflowPageOpen", "drawingOpen", "drawingEditable"];

const press = (
  key: string,
  code: string,
  held: Partial<Record<"shiftKey" | "metaKey" | "ctrlKey" | "altKey", true>> = {},
) =>
  ({
    key,
    code,
    shiftKey: false,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    ...held,
  }) as KeyboardEvent;

const keys = keysFrom(DEFAULT_RESOLVED_KEYBINDINGS, () => undefined, mac);

describe("the table of keys", () => {
  it("has a key for every name, which leads back to that name", () => {
    for (const name of keyNames) {
      const caps = keys.capsOf(name);
      expect(caps.length, name).toBeGreaterThan(0);
    }
    const letters = {
      n: "needsYou",
      m: "memory",
      t: "templates",
      o: "newChat",
      v: "chatOrDrawing",
      p: "project",
      g: "projects",
    };
    for (const [key, name] of Object.entries(letters)) {
      const pressed = press(key, `Key${key.toUpperCase()}`);
      expect(keys.nameOf(pressed, everywhere)).toBe(`navigation.${name}`);
    }
  });

  it("knows a key only where its page is open", () => {
    const add = press("a", "KeyA");
    expect(keys.nameOf(add, everywhere)).toBe("drawing.addAgent");
    expect(keys.nameOf(add, ["workflowPageOpen", "drawingOpen"])).toBeNull();
    expect(keys.nameOf(add, [])).toBeNull();
  });

  it("leaves the keys of the app as they are, and is no part of them elsewhere", () => {
    const usage = { platform: mac, context: { usagePageOpen: true } };
    const at = (key: string) =>
      resolveShortcutCommand(
        press(key, `Key${key.toUpperCase()}`),
        DEFAULT_RESOLVED_KEYBINDINGS,
        usage,
      );
    expect(["c", "t", "l", "n"].map(at)).toEqual([
      "usage.cost",
      "usage.tokens",
      "usage.limits",
      null,
    ]);
    expect(keys.nameOf(press("n", "KeyN", { metaKey: true }), everywhere)).toBeNull();
    expect(keys.nameOf(press("t", "KeyT", { altKey: true }), everywhere)).toBeNull();
  });

  it("hears ? and / and + where they are on an American and on a German keyboard", () => {
    const shift = { shiftKey: true } as const;
    const list = "navigation.keyboard";
    expect(keys.nameOf(press("?", "Slash", shift), everywhere)).toBe(list);
    expect(keys.nameOf(press("?", "Minus", shift), everywhere)).toBe(list);
    expect(keys.nameOf(press("/", "Slash"), everywhere)).toBe("sidebar.search");
    expect(keys.nameOf(press("/", "Digit7", shift), everywhere)).toBe("sidebar.search");
    expect(keys.nameOf(press("+", "Equal", shift), everywhere)).toBe("drawing.zoomIn");
    expect(keys.nameOf(press("+", "BracketRight"), everywhere)).toBe("drawing.zoomIn");
    expect(keys.nameOf(press("-", "Slash"), everywhere)).toBe("drawing.zoomOut");
  });

  it("takes a sign only as itself, wherever its key is", () => {
    // What stands on the American places of / m and - on a French and on a German keyboard.
    const others = [
      press("!", "Slash"),
      press(",", "KeyM"),
      press(")", "Minus"),
      press("ß", "Minus"),
      press("Dead", "Equal"),
    ];
    expect(others.map((one) => keys.nameOf(one, everywhere))).toEqual(others.map(() => null));
    // A letter goes by the letter, and where the alphabet has no such letter, by its place.
    expect(keys.nameOf(press("m", "Semicolon"), everywhere)).toBe("navigation.memory");
    expect(keys.nameOf(press("ь", "KeyM"), everywhere)).toBe("navigation.memory");
  });
});

describe("a file of the version before", () => {
  // The server writes what is new above what the file has.
  const older = DEFAULT_KEYBINDINGS.filter((rule) => !COMBRATON_KEYBINDINGS.includes(rule));
  const table = compileResolvedKeybindingsConfig([...COMBRATON_KEYBINDINGS, ...older]);

  it.each([mac, "Win32", linux])("has each key of ours, on %s", (platform) => {
    const now = keysFrom(table, () => undefined, platform);
    const fresh = keysFrom(DEFAULT_RESOLVED_KEYBINDINGS, () => undefined, platform);
    const held = platform === mac ? { metaKey: true as const } : { ctrlKey: true as const };
    expect(now.nameOf(press("Enter", "Enter", held), everywhere)).toBe("drawing.run");
    for (const name of keyNames) expect(now.capsOf(name), name).toEqual(fresh.capsOf(name));
    for (const { key, command } of COMBRATON_KEYBINDINGS) {
      if (key.startsWith("mod+")) continue;
      const shiftKey = key.startsWith("shift+");
      const pressed = { ...press(shiftKey ? key.slice(6) : key, ""), shiftKey };
      expect(now.nameOf(pressed, everywhere), key).toBe(command);
    }
  });
});

describe("the signs of the keys", () => {
  it("are those of the system", () => {
    const onLinux = keysFrom(DEFAULT_RESOLVED_KEYBINDINGS, () => undefined, linux);
    expect(keys.capsOf("drawing.run")).toEqual([["⌘", "Enter"]]);
    expect(onLinux.capsOf("drawing.run")).toEqual([["Ctrl", "Enter"]]);
    expect(keys.ofApp).toEqual({ search: [["⌘", "K"]], send: [["Enter"]] });
    expect(onLinux.ofApp.search).toEqual([["Ctrl", "K"]]);
  });

  it("are those that send a message, as the settings say", () => {
    const sentBy = (platform: string) =>
      keysFrom(DEFAULT_RESOLVED_KEYBINDINGS, () => undefined, platform, "mod-enter").ofApp.send;
    expect(sentBy(mac)).toEqual([["⌘", "Enter"]]);
    expect(sentBy(linux)).toEqual([["Ctrl", "Enter"]]);
  });

  it("name each sign once, without the Shift that types it", () => {
    expect(keys.capsOf("navigation.keyboard")).toEqual([["?"]]);
    expect(keys.capsOf("sidebar.search")).toEqual([["/"]]);
    expect(keys.capsOf("drawing.zoomIn")).toEqual([["+"], ["="]]);
    expect(keys.capsOf("drawing.removeStep")).toEqual([["Delete"], ["Backspace"]]);
  });

  it("follow what the person changed, and so do the keys", () => {
    const rules = DEFAULT_KEYBINDINGS.filter(({ command }) => command !== "drawing.addAgent");
    const changed = keysFrom(
      compileResolvedKeybindingsConfig([
        ...rules,
        { key: "shift+x", command: "drawing.addAgent", when: "drawingEditable" },
      ]),
      () => undefined,
      mac,
    );
    expect(changed.capsOf("drawing.addAgent")).toEqual([["⇧", "X"]]);
    expect(changed.nameOf(press("a", "KeyA"), everywhere)).toBeNull();
    expect(changed.nameOf(press("X", "KeyX", { shiftKey: true }), everywhere)).toBe(
      "drawing.addAgent",
    );
  });
});
