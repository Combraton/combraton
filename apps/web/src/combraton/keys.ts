// Our keys as they stand in the app's list of shortcuts, with what the person changed in the settings.
import type {
  KeybindingCommand,
  KeybindingShortcut,
  ResolvedKeybindingsConfig,
} from "@combraton-base/contracts";
import { type KeyName, keyNames } from "@combraton/drawing/keys";
import type { Host } from "@combraton/web";

import {
  effectiveShortcutsForCommand,
  formatShortcutKeyParts,
  resolveShortcutCommand,
} from "../keybindings";

const isOurs = (command: KeybindingCommand | null): command is KeyName =>
  keyNames.some((name) => name === command);

// Shift is not named for a sign that is typed with it: "?" says it all, on every keyboard.
const signsOf = (shortcut: KeybindingShortcut, platform: string) =>
  formatShortcutKeyParts(
    /^[^a-z0-9]$/.test(shortcut.key) ? { ...shortcut, shiftKey: false } : shortcut,
    platform,
  );

function capsIn(table: ResolvedKeybindingsConfig, platform: string) {
  // As on a drawing that can be changed, where every key of ours works.
  const context = { workflowPageOpen: true, drawingOpen: true, drawingEditable: true };
  return (command: KeybindingCommand) => {
    const found = effectiveShortcutsForCommand(table, command, { platform, context });
    const each = new Map(
      found.toReversed().map((shortcut) => {
        const signs = signsOf(shortcut, platform);
        return [signs.join(" "), signs];
      }),
    );
    return [...each.values()];
  };
}

/** What our screens ask about keys, answered from the app's own list. */
export function keysFrom(
  table: ResolvedKeybindingsConfig,
  openSettings: () => void,
  platform = navigator.platform,
): Host["keys"] {
  const capsOf = capsIn(table, platform);
  return {
    // What else the app has on the same key goes first where both could work, and is not ours then.
    nameOf: (event, places) => {
      const command = resolveShortcutCommand(event, table, {
        platform,
        context: Object.fromEntries(places.map((place) => [place, true])),
      });
      return isOurs(command) ? command : null;
    },
    capsOf,
    ofApp: [
      { does: "Search everything", caps: capsOf("commandPalette.toggle") },
      { does: "Show or hide the sidebar", caps: capsOf("sidebar.toggle") },
      { does: "New chat", caps: capsOf("chat.new") },
    ],
    openSettings,
  };
}
