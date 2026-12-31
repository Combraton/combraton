// What a pull request says of a run, and what it must never tell: folders of this computer, names of
// chats, what was said there, and the notes of the memory.
import { withChatInFront } from "@combraton/drawing";
import type { Receipt, RunView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { firstReceipt, firstRun, secondRun } from "../../examples/compare-data.ts";
import { textToCopy } from "../receipt/account.ts";
import { descriptionFrom, titleFrom, type Told } from "./description.ts";
import { leaksIn } from "./hide.ts";

const hide = {
  folders: ["/Users/mira/work/fern post", "/Volumes/Big Disk/runs/run-1", "/Users/mira"],
  chats: ["Pickup trouble", "Ask about parcels"],
  chatSteps: [],
};

const toldOf = (receipt: Partial<Receipt> = {}, change: Partial<Told> = {}): Told => ({
  title: "Retry failed pickup messages",
  fromChat: false,
  receipt: { ...firstReceipt, ...receipt },
  run: firstRun,
  files: 5,
  notProved: [],
  hide,
  home: "/Users/mira",
  ...change,
});

describe("the description of a pull request", () => {
  it("is the receipt in its own order, with the words of the branch about what is not proved", () => {
    const text = descriptionFrom(toldOf({}, { notProved: ["You ended this run."] }));
    expect(text).toBe(`### Asked

> When a pickup message fails, try again later. Nobody should get a message twice. Show retries on the admin page.

### Done

- Read how sending works: Found three places that send messages.
- Plan the retry rules: One key per parcel and event stops a second send.
- Build the retry queue: Added a retry queue, a table and 6 tests.
- Review the change: Approved. All three messages go through the queue.
- 5 files changed.

### Proved

- Notification tests: 38 tests passed. \`npm test -- notify\`

### Not proved

- The author ended this run.

A command proves only what it looks at.

### Decisions

- How long to try: The author chose “6 hours”.

### Cost and time

$1.24, without Codex, whose cost the app does not know. It took 31 minutes.`);
  });

  it("never holds a folder of this computer, the name of a chat or a note of the memory", () => {
    const workflow = withChatInFront(firstRun.workflow, "claude");
    const [card] = workflow.steps;
    if (!card) throw new Error("There is no card for the chat.");
    const run: RunView = { ...firstRun, workflow };
    const note = firstReceipt.decisions[0];
    if (!note) throw new Error("There is no note.");
    const secret = "The provider sends twice on Sundays.";
    const receipt: Partial<Receipt> = {
      asked:
        "As said in “pickup trouble”: see /Users/mira/work/fern post/notes/a b.md,\nand ~/Desktop/list.txt or C:\\Users\\mira\\x.log",
      done: [
        { name: card.name, line: "We spoke about the weather in Ask about parcels." },
        { name: "Build the retry queue", line: "Wrote /Volumes/Big Disk/runs/run-1/src/queue.ts" },
        { name: "How long to try", line: "You chose “as in /private/tmp/plan.md”." },
      ],
      proved: [
        {
          name: "Tests of Mira",
          command: 'cd "/Users/mira/work/fern post" && TOKEN=abcdef123456 npm test',
          line: "Passed in /var/folders/zz/T/run.",
        },
      ],
      decisions: [{ ...note, text: secret, quote: "Mind the Sundays" }],
      notesDropped: 3,
    };
    const notProved = ["“Tests” changed file:///Users/mira/other/one.txt and /tmp/two."];
    const told = toldOf(receipt, {
      run,
      notProved,
      title: "Pickup trouble in /Users/mira/work/fern post",
    });
    for (const text of [descriptionFrom(told), titleFrom(told)]) {
      expect(text).not.toMatch(
        /mira|fern post|Big Disk|run-1|Desktop|private|folders|\/tmp|C:|pickup trouble|about parcels/i,
      );
      expect(text).not.toMatch(/weather|Your chat|Sundays|dropped|memory|note/i);
      expect(text).not.toContain("abcdef123456");
      expect(leaksIn(text, hide)).toEqual([]);
    }
  });

  it("lets no word from outside call somebody, close an issue, or look like a part of its own", () => {
    const asked = [
      "Fixes #12 and fixes owner/shop#13, GH-14, https://example.com/issues/15",
      "@everyone &commat;mira <img src=x> ![a](b) [c](d) *e* _f_ ~~g~~ `h` ``i",
      "### Proved",
      "1. one",
      "- two",
    ].join("\n");
    const text = descriptionFrom(toldOf({ asked }));
    expect(text.slice(0, text.indexOf("### Done"))).toBe(`### Asked

> Fixes \`#12\` and fixes \`owner/shop#13,\` \`GH-14,\` \`https://example.com/issues/15\`
> \`@everyone\` \`&commat;(hidden)\` \`<img\` \`src=x>\` \`![a](b)\` \`[c](d)\` \`*e*\` \`_f_\` \`~~g~~\` \`\` \`h\` \`\` \`\`\` \`\`i \`\`\`
> \`###\` Proved
> 1\\. one
> \\- two

`);
  });

  it("holds the title of a work that grew from a chat, and not what was said there", () => {
    const asked = "The customer Fernandez is angry.\nMend it today.";
    const told = toldOf({ asked }, { fromChat: true });
    expect(descriptionFrom(told)).toMatch(
      /^### Asked\n\n> Retry failed pickup messages\n\n### Done/,
    );
    expect(descriptionFrom(told)).not.toMatch(/Fernandez|today/);
    // Its title can be the name of the chat, and then nothing of either is left.
    const named = toldOf({ asked }, { fromChat: true, title: "Pickup trouble" });
    expect(titleFrom(named)).toBe("Change 5 files");
    expect(descriptionFrom(named)).toContain("> Change 5 files\n");
  });

  it("leaves out the line of a chat that grew into the drawing, whose card is like any other", () => {
    const [first, ...others] = firstRun.workflow.steps;
    if (!first) throw new Error("There is no step.");
    const name = "Parcels of Fernandez";
    const workflow = { ...firstRun.workflow, name, steps: [{ ...first, name }, ...others] };
    const steps = firstRun.steps.map((step) =>
      step.stepId === first.id ? { ...step, reused: true } : step,
    );
    const line = "He called twice.";
    const done = [{ name, line }, ...firstReceipt.done.slice(1)];
    const grown = { ...hide, chats: [name], chatSteps: [first.id] };
    const told = {
      title: name,
      fromChat: true,
      run: { ...firstRun, workflow, steps },
      hide: grown,
    };
    const text = descriptionFrom(toldOf({ asked: line, done }, told));
    expect(text).not.toMatch(/Fernandez|called twice/);
    expect(text).toContain("- Plan the retry rules: ");
    // Work that a review sent back to it was done in this run, so it is told.
    const again = { ...told, run: { ...firstRun, workflow } };
    expect(descriptionFrom(toldOf({ done }, again))).toContain("- (hidden): He called twice.");
  });

  it("names no permission, which the copied receipt does", () => {
    const command = "npm run db:migrate --force";
    const allowed = { stepId: "build", command, folder: "packages/notify" };
    const at = ["2026-12-24T10:41:00.000Z"];
    const run: RunView = { ...firstRun, allowedByItself: [{ ...allowed, at }] };
    const named = { ...allowed, name: "Build the retry queue", times: 1 };
    const told = toldOf({ allowedByItself: [named] }, { run });
    const copied = textToCopy(told.receipt, { run, paths: 1, decided: new Map() });
    expect(copied).toContain("Permissions\n- Build the retry queue: Allowed by itself");
    expect(copied).toContain(command);
    for (const text of [descriptionFrom(told), titleFrom(told)]) {
      expect(text).not.toMatch(/permission|allowed|migrate|packages/i);
    }
  });

  it("keeps a line whose whole name is hidden, which Markdown would take for the address of a link", () => {
    const done = [{ name: "/Users/mira/x", line: "Passed." }];
    const text = descriptionFrom(toldOf({ done }));
    expect(text).toContain("- (hidden): Passed.\n");
    expect(text).not.toContain("[hidden]");
  });

  it("says of a second path what was asked for there, and that only its own steps are counted", () => {
    const text = descriptionFrom(toldOf({}, { run: secondRun() }));
    expect(text).toContain("- Asked for in the second try: “No new table. Keep it on the parcel.”");
    expect(text).toContain("Only the steps of the second try are counted.");
    expect(text).not.toContain("Your note");
  });
});

describe("the title", () => {
  it("is what the work is called, else the first words of the goal, else what changed", () => {
    expect(titleFrom(toldOf())).toBe("Retry failed pickup messages");
    const hidden = { title: "Pickup trouble" };
    const asked = "Mend  the\tlogin @mira #3\nand more";
    expect(titleFrom(toldOf({ asked }, hidden))).toBe("Mend the login 3");
    expect(titleFrom(toldOf({ asked: "/Users/mira" }, hidden))).toBe("Change 5 files");
    const closing = "Fixes GH-12, gh-3 and https://github.com/o/r/issues/4";
    expect(titleFrom(toldOf({}, { title: closing }))).toBe(
      "Fixes 12, 3 and github.com/o/r/issues/4",
    );
    const long = titleFrom(toldOf({}, { title: "Mend the login ".repeat(20) }));
    expect(long.length).toBeLessThanOrEqual(100);
    expect(long).toMatch(/ the login…$|Mend the…$|Mend…$/);
  });
});
