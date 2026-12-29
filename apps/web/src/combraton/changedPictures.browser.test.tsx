// A changed picture in the changes of a run and of a step: before and now, only once it is opened.
import type { NoPicture, PictureSide, RunFilePicture, StepDetails } from "@combraton/drawing/views";
import { boat } from "@combraton/web/examples/boat.ts";
import { changedFile, filesOf } from "@combraton/web/examples/changed-files.ts";
import type { Calls } from "@combraton/web";
import { describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { ownComments, patchOf } from "./lineCommentsExample";
import { aMoment, liveExample } from "./liveExample";

const path = "emails/pictures/parcel.png";
const workflow = page.getByRole("complementary", { name: "The whole workflow" });
const row = workflow.getByRole("button", { name: /^parcel\.png/ });
const picture = (name: string) => page.getByRole("img", { name, exact: true });
const words = (text: string) => page.getByText(text, { exact: false });
const none = (noPicture: NoPicture["noPicture"], bytes: number | null = null): NoPicture => ({
  noPicture,
  width: null,
  height: null,
  bytes,
});

/** A run with one changed picture. `asked` are the sides that the page asked for. */
function changed(sides: Partial<Record<PictureSide, RunFilePicture>> = {}) {
  const asked: PictureSide[] = [];
  let changedAt = "2026-03-17T10:00:00.000Z";
  let news = 0;
  const example = liveExample("files-hard", () => ({
    runFiles: ({ runId }) => {
      const other = changedFile("a.ts", { changedAt: new Date(news).toISOString() });
      const file = changedFile(path, { added: null, removed: null, changedAt });
      return Promise.resolve(filesOf(runId, [file, other]));
    },
    runFilePicture: ({ side }) => {
      asked.push(side);
      return Promise.resolve({ ...boat, ...sides }[side]);
    },
  }));
  return {
    asked,
    open: async () => {
      const screen = await example.show({ whole: "changes" });
      await expect.element(row).toBeVisible();
      return screen;
    },
    /** The server says that files changed, this one or only the other one. */
    tell: (at = changedAt) => {
      changedAt = at;
      news += 1;
      const now = news;
      example.change((run) => ({ ...run, filesNews: now }));
    },
  };
}

describe("a changed picture of a run", () => {
  it("stands there before and now, with its sizes and the way into a program", async () => {
    const { asked, open } = changed();
    await using _screen = await open();
    await aMoment();
    expect(asked).toEqual([]);
    await row.click();
    const [before, now] = [picture(`Before: ${path}`), picture(`Now: ${path}`)];
    await expect.element(before).toBeVisible();
    await expect.element(now).toBeVisible();
    expect(asked).toEqual(["before", "now"]);
    await expect.poll(() => now.element()).toHaveProperty("naturalWidth", 160);
    await expect.element(words("160 × 96, 143 bytes").first()).toBeVisible();
    await expect.element(words("there are no lines")).not.toBeInTheDocument();
    await expect.element(page.getByRole("button", { name: /^Open .*parcel\.png/ })).toBeVisible();
    // Beside each other, and neither is wider than it is itself.
    const [left, right] = [before, now].map((one) => one.element().getBoundingClientRect());
    expect(left?.top).toBe(right?.top);
    expect(right?.left).toBeGreaterThan(left?.right ?? Infinity);
    expect(right?.width).toBe(160);
  });

  it.each([
    ["new", "before", "Now", "Before"],
    ["gone", "now", "Before", "Now"],
  ] as const)("has only one side when it is %s", async (_what, missing, there, notThere) => {
    const { open } = changed({ [missing]: none("notThere") });
    await using _screen = await open();
    await row.click();
    await expect.element(picture(`${there}: ${path}`)).toBeVisible();
    await expect.element(page.getByText(notThere, { exact: true })).not.toBeInTheDocument();
  });

  it("says why one side is missing, and shows the other", async () => {
    const { open } = changed({ before: none("tooLarge", 7_340_032) });
    await using _screen = await open();
    await row.click();
    await expect.element(picture(`Now: ${path}`)).toBeVisible();
    await expect.element(words("This picture is too large to show here.")).toBeVisible();
    await expect.element(words("7 MB")).toBeVisible();
  });

  it.each([
    ["tooLarge", "This picture is too large to show here."],
    ["notPicture", "Only PNG, JPEG, GIF and WebP pictures are shown here."],
    ["inLfs", "This picture is in Git LFS."],
  ] as const)("is a sentence with the reason when neither can be shown: %s", async (why, says) => {
    const { open } = changed({ before: none(why), now: none(why) });
    await using _screen = await open();
    await row.click();
    await expect.element(words(says)).toBeVisible();
    await expect.element(words("It had 41 KB and has 38 KB now.")).toBeVisible();
    await expect.element(page.getByText("Now", { exact: true })).not.toBeInTheDocument();
  });

  it("says that only the rights changed when both sides are the same file", async () => {
    const { open } = changed({ now: boat.before });
    await using _screen = await open();
    await row.click();
    await expect.element(words("Only the rights of this file changed.")).toBeVisible();
    await expect.element(picture(`Before: ${path}`)).toBeVisible();
  });

  it("stands quietly in the list when git has only the small text of Git LFS", async () => {
    const small = { added: null, removed: null, inLfs: true };
    const example = liveExample("files-hard", () => ({
      runFiles: ({ runId }) => {
        const film = changedFile("film.mp4", small);
        return Promise.resolve(filesOf(runId, [changedFile(path, small), film]));
      },
    }));
    await using _screen = await example.show({ whole: "changes" });
    const named = (name: RegExp) => workflow.getByRole("button", { name });
    await expect.element(named(/^parcel\.png.*Picture/)).toBeVisible();
    await expect.element(named(/^film\.mp4.*Git LFS/)).toBeVisible();
  });

  it("is asked for again only when this file changed", async () => {
    const { asked, open, tell } = changed();
    await using _screen = await open();
    await row.click();
    await expect.element(picture(`Now: ${path}`)).toBeVisible();
    tell();
    await aMoment();
    expect(asked).toHaveLength(2);
    tell("2026-03-17T10:05:00.000Z");
    await expect.poll(() => asked).toHaveLength(4);
    await row.click();
    tell("2026-03-17T10:06:00.000Z");
    await aMoment();
    expect(asked).toHaveLength(4);
  });

  it("says that it is damaged instead of showing nothing", async () => {
    const { open } = changed({ now: { ...boat.now, data: btoa("no picture") } });
    await using _screen = await open();
    await row.click();
    await expect.element(words("This picture is damaged.")).toBeVisible();
    await expect.element(picture(`Before: ${path}`)).toBeVisible();
  });

  it("stands still for a person who asked for less motion", async () => {
    const { matchMedia } = window;
    const wish = "(prefers-reduced-motion: reduce)";
    using _wish = vi.spyOn(window, "matchMedia").mockImplementation((query) =>
      // The same question, answered with yes.
      matchMedia.call(window, query === wish ? "all" : query),
    );
    const { open } = changed();
    await using _screen = await open();
    await row.click();
    const now = picture(`Now: ${path}`);
    await expect.element(now).toBeVisible();
    const canvas = now.element();
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error("It is an image that can move.");
    // The sail has its colour, so the picture is drawn.
    const sail = () => [...(canvas.getContext("2d")?.getImageData(96, 40, 1, 1).data ?? [])];
    await expect.poll(sail).toEqual([214, 115, 62, 255]);
  });
});

describe("a changed picture of a step", () => {
  it("is shown on a click, for that step", async () => {
    const asked: unknown[] = [];
    const example = liveExample("files", (base) => ({
      stepDetails: async (input) => ({
        ...(await base.stepDetails(input)),
        changedFiles: [{ path, how: "changed", patch: null }],
      }),
      runFilePicture: ({ runId: _run, ...input }) => {
        asked.push(input);
        return Promise.resolve(boat[input.side]);
      },
    }));
    await using _screen = await example.show({ stepId: "build", tab: "changes" });
    const show = page.getByRole("button", { name: "Show parcel.png" });
    await expect.element(show).toHaveAttribute("aria-expanded", "false");
    expect(asked).toEqual([]);
    await show.click();
    await expect.element(picture(`Before: ${path}`)).toBeVisible();
    await expect.element(picture(`Now: ${path}`)).toBeVisible();
    const which = { path, stepId: "build", round: null };
    expect(asked).toEqual([
      { ...which, side: "before" },
      { ...which, side: "now" },
    ]);
    await page.getByRole("button", { name: "Hide parcel.png" }).click();
    await expect.element(picture(`Now: ${path}`)).not.toBeInTheDocument();
  });

  /** A step at work that changed these files. `tell` says that there is news of them. */
  function stepWith(first: StepDetails["changedFiles"]) {
    const asked: string[] = [];
    let [files, news] = [first, 0];
    const calls = (base: Calls): Partial<Calls> => ({
      stepDetails: async (input) => ({ ...(await base.stepDetails(input)), changedFiles: files }),
      runFilePicture: ({ path: of, side }) => {
        asked.push(`${side} ${of}`);
        const isMoved = side === "before" && of === "b.png";
        return Promise.resolve({ ...boat[side], ...(isMoved ? { movedFrom: "old/a.png" } : {}) });
      },
    });
    const example = liveExample("files", calls, { host: ownComments("files-chat-build") });
    return {
      asked,
      open: () => example.show({ stepId: "build", tab: "changes" }),
      tell: (next: StepDetails["changedFiles"]) => {
        files = next;
        news += 1;
        const now = news;
        example.change((run) => ({ ...run, filesNews: now }));
      },
    };
  }
  const button = (name: string) => page.getByRole("button", { name, exact: true });

  it("is named with its folder where two have one name, and says which one is gone", async () => {
    const { open } = stepWith([
      { path: "a.ts", how: "changed", patch: patchOf("a.ts", "@@ -1 +1 @@\n-old\n+new\n") },
      { path: "light/icon.png", how: "removed", patch: null },
      { path: "dark/icon.png", how: "changed", patch: null },
      { path: "dark/other.png", how: "removed", patch: null },
    ]);
    await using _screen = await open();
    // Beside lines, only the buttons stand there: no heading names the files.
    await expect.element(words("Click a line, or press Enter on it")).toBeVisible();
    await expect.element(button("Show light/icon.png, removed")).toBeVisible();
    await expect.element(button("Show dark/icon.png")).toBeVisible();
    await expect.element(button("Show other.png, removed")).toBeVisible();
  });

  it("says the old name of one that the step moved", async () => {
    const { open } = stepWith([{ path: "b.png", how: "added", patch: null }]);
    await using _screen = await open();
    await button("Show b.png").click();
    await expect.element(words("Its name was old/a.png.")).toBeVisible();
    await expect.element(picture("Before: old/a.png")).toBeVisible();
    await expect.element(picture("Now: b.png")).toBeVisible();
  });

  it("is asked for again only when it is another one", async () => {
    const file = { path, how: "changed", patch: null } as const;
    const { asked, open, tell } = stepWith([{ ...file, content: "1 2" }]);
    await using _screen = await open();
    await button("Show parcel.png").click();
    await expect.element(picture(`Now: ${path}`)).toBeVisible();
    tell([{ ...file, content: "1 2" }]);
    await aMoment();
    expect(asked).toHaveLength(2);
    // Who looks at it is not disturbed: the new one waits until they want it.
    tell([{ ...file, content: "1 3" }]);
    const newest = page.getByRole("button", { name: /Show them as they are now/ });
    await expect.element(newest).toBeVisible();
    expect(asked).toHaveLength(2);
    await newest.click();
    await expect.poll(() => asked).toHaveLength(4);
  });

  it("does not show the small text of Git LFS as lines", async () => {
    const small = "version https://git-lfs.github.com/spec/v1";
    const [old, now] = ["a", "b"].map((letter) => `oid sha256:${letter.repeat(64)}`);
    const part = `@@ -1,3 +1,3 @@\n ${small}\n-${old}\n+${now}\n size 9\n`;
    const patch = `--- a/${path}\n+++ b/${path}\n${part}`;
    const example = liveExample("files", (base) => ({
      stepDetails: async (input) => ({
        ...(await base.stepDetails(input)),
        changedFiles: [{ path, how: "changed", patch }],
      }),
      runFilePicture: () => Promise.resolve(none("inLfs")),
    }));
    await using _screen = await example.show({ stepId: "build", tab: "changes" });
    await page.getByRole("button", { name: "Show parcel.png" }).click();
    await expect.element(words("This picture is in Git LFS.")).toBeVisible();
    await expect.element(words(small)).not.toBeInTheDocument();
  });
});
