// The keys of the examples page: those that the table begins with, read in the simplest way.
import { keyNames, ownKeys } from "@combraton/drawing/keys";

import type { Host } from "../src/index.ts";

const signs: Readonly<Record<string, string>> = {
  mod: "⌘",
  enter: "Enter",
  delete: "Delete",
  backspace: "Backspace",
};

const nameOf = (event: KeyboardEvent) => {
  const key = event.key.toLowerCase();
  const pressed = event.metaKey || event.ctrlKey ? `mod+${key}` : key;
  return (name: (typeof keyNames)[number]) =>
    ownKeys[name].keys.some((one) => one === pressed || one === `shift+${pressed}`);
};

/** The keys as they are before anybody changes them, on a Mac. */
export const fakeKeys: Host["keys"] = {
  nameOf: (event, places) =>
    event.altKey
      ? null
      : (keyNames.filter((name) => places.includes(ownKeys[name].place)).find(nameOf(event)) ??
        null),
  capsOf: (name) =>
    ownKeys[name].keys
      .filter((key) => !key.startsWith("shift+") || key === "shift+?")
      .map((key) =>
        key === "+"
          ? [key]
          : key
              .replace("shift+", "")
              .split("+")
              .map((part) => signs[part] ?? part.toUpperCase()),
      ),
  ofApp: [
    { does: "Search everything", caps: [["⌘", "K"]] },
    { does: "Show or hide the sidebar", caps: [["⌘", "B"]] },
    { does: "New chat", caps: [["⌘", "N"]] },
  ],
  openSettings: () => undefined,
};
