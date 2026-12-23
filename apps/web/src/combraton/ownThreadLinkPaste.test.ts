import { threadChipCopyTarget } from "@combraton-base/client-runtime/thread-reference";
import { EnvironmentId, ThreadId } from "@combraton-base/contracts";
import { threadContextRecord } from "@combraton-base/shared/composerContextReferences";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import {
  importPastedComposerText,
  readPastedComposerClipboard,
} from "../components/composerInlineTokenPaste";

const thread = {
  environmentId: EnvironmentId.make("env-1"),
  threadId: ThreadId.make("thread-1"),
};
const chip = (title: string) =>
  `[${title}](combraton-context://v1/thread/${threadContextRecord(thread, title).contextId})`;

/** Pastes plain text, as another app or a note gives it, into a composer that can read every thread. */
const paste = (text: string) =>
  importPastedComposerText(
    readPastedComposerClipboard({ getData: (type) => (type === "text/plain" ? text : "") }),
    (fragment) => new Map(fragment.records.map((record) => [record.contextId, record.contextId])),
  );

const openPageAt = (origin: string) => vi.stubGlobal("window", { location: new URL(origin) });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("pasting a link to this server as plain text", () => {
  it.each(["http://localhost:4773", "https://machine.example:8443"])(
    "gives the chip of a link copied at %s",
    (origin) => {
      openPageAt(origin);
      const copied = threadChipCopyTarget(thread, "Fix the login flow", origin).value;
      expect(copied).toBe(`${origin}/threads/env-1/thread-1`);
      // This app lists no such thread here, so the chip takes the link's label, or "Thread".
      expect(paste(`See ${copied}.`)).toBe(`See ${chip("Thread")}.`);
      expect(paste(`[Login](${copied})`)).toBe(chip("Login"));
    },
  );

  it("names the chip with our address as it was written, not in the reader's form", () => {
    openPageAt("http://localhost:4773");
    const ours = "http://localhost:4773/threads/env-1/thread-1";
    const { context } = readPastedComposerClipboard({
      getData: (type) => (type === "text/plain" ? `[${ours}](${ours})` : ""),
    });
    expect(context?.records).toMatchObject([{ label: ours, title: ours }]);
  });

  it("leaves a link to another server as it was", () => {
    openPageAt("http://localhost:4773");
    const text = "[Login](http://localhost:5000/threads/env-1/thread-1)";
    expect(paste(text)).toBe(text);
  });

  it("leaves every link it makes no chip of exactly as it was", () => {
    openPageAt("http://localhost:4773");
    const ours = "http://localhost:4773/threads/env-1/thread-1";
    const theirs = "https://app.combraton.invalid/threads/env-1/thread-1";
    const kept = [
      `\`${ours}\``,
      `\`\`\`\n${ours}\n${theirs}\n\`\`\``,
      `[elsewhere](https://example.test/?next=${ours})`,
      `${ours}/more`,
    ].join("\n\n");
    expect(paste(kept)).toBe(kept);
    expect(paste(`${ours}\n\n${kept}`)).toBe(`${chip("Thread")}\n\n${kept}`);
  });
});
