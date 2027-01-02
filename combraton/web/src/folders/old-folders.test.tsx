import { CallError, type FolderHolds, type OldFolders } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { works as examples } from "../../examples/works.ts";
import { TakePath } from "../receipt/take-path.tsx";
import { folderSentence } from "../drawing/run-end-words.ts";
import { OldFoldersList } from "./old-folders.tsx";
import { removeFolders } from "./use-old-folders.ts";
import { bytesOf, factsOf, folderWords, isTickedAtFirst, sizeWords } from "./words.ts";

const workWith = (workId: string, ...holds: readonly FolderHolds[]): OldFolders => ({
  workId,
  title: `Work ${workId}`,
  endedAt: "2026-12-03T10:00:00.000Z",
  folders: holds.map((one, index) => ({
    runId: `${workId}-${index}`,
    path: "first",
    holds: one,
    state: `state ${workId}-${index}`,
    bytes: 1_200_000,
  })),
});

const lost = "Not in your folder yet. Its changes would be gone.";

describe("the list of old folders", () => {
  it("ticks only work whose changes are all in the person's folder", () => {
    const ticked = (...holds: readonly FolderHolds[]) => isTickedAtFirst(workWith("one", ...holds));
    expect(ticked("merged")).toBe(true);
    expect(ticked("merged", "nothing")).toBe(true);
    const never: readonly FolderHolds[] = ["changes", "changedSince", "unknown", "rest"];
    for (const holds of never)
      expect([ticked(holds), ticked("merged", holds)]).toEqual([false, false]);
    expect(ticked("nothing")).toBe(false);
  });

  it("says of each work what would be gone", () => {
    const words = (...holds: readonly FolderHolds[]) => folderWords(workWith("one", ...holds));
    expect(words("changes")).toBe(lost);
    expect(words("changes", "changes")).toBe(lost);
    expect(words("merged")).toBe("Its changes are in your folder.");
    expect(words("merged", "changes")).toBe(
      "Its changes are in your folder. Another run of it is not in your folder. The changes of that run would be gone.",
    );
    expect(words("changedSince")).toContain("Those changes would be gone.");
    expect(words("unknown")).toContain("They could be gone.");
    expect(words("nothing")).toBe("No file was changed in its project's folder.");
  });

  it("shows sizes in words, and says when one is not known", () => {
    expect([1_240_000_000, 34_000_000, 900, null].map(sizeWords)).toEqual([
      "1.2 GB",
      "34 MB",
      "less than 1 MB",
      "size not known",
    ]);
    const work = workWith("one", "merged", "changes");
    expect(factsOf(work)).toBe("Ended Dec 3, 2026, 2.4 MB");
    // A time that cannot be read is left out, and does not take the whole list away.
    expect(factsOf({ ...work, endedAt: "soon" })).toBe("Ended, 2.4 MB");
    const unknown = { folders: work.folders.map((one) => ({ ...one, bytes: null })) };
    expect(bytesOf([work, unknown])).toBeNull();
  });

  it("offers to remove what is ticked, by its count", () => {
    const works = [workWith("merged", "merged"), workWith("open", "changes")];
    const list = renderToStaticMarkup(<OldFoldersList works={works} onRemoved={() => undefined} />);
    expect(list.match(/checked=""/g)).toHaveLength(1);
    expect(list).toContain("Remove 1 folder<");
    expect(list).toContain(lost);
    const none = renderToStaticMarkup(
      <OldFoldersList works={works.slice(1)} onRemoved={() => undefined} />,
    );
    expect(none).toMatch(/disabled=""[^>]*>Remove folders</);
    const empty = renderToStaticMarkup(<OldFoldersList works={[]} onRemoved={() => undefined} />);
    expect(empty).toContain("No old run has a folder left.");
  });

  it("sends the files that the person saw, and goes on after one that cannot go", async () => {
    const sent: unknown[] = [];
    const refused = new CallError({ reason: "failed", message: "It is stuck.", nextAction: "" });
    const removeOldFolder = (input: { readonly runId: string; readonly seen: string }) => {
      sent.push(input);
      return input.runId === "a-0" ? Promise.reject(refused) : Promise.resolve({});
    };
    const works = [workWith("a", "merged", "changes"), workWith("b", "merged")];
    const { runIds, failures } = await removeFolders({ removeOldFolder }, works, () => undefined);
    expect(sent).toEqual([
      { runId: "a-0", seen: "state a-0" },
      { runId: "a-1", seen: "state a-1" },
      { runId: "b-0", seen: "state b-0" },
    ]);
    expect([...runIds]).toEqual(["a-1", "b-0"]);
    expect([...failures]).toEqual([["a", refused]]);
  });
});

it("cannot merge a run without its folder, and says why", () => {
  const { runs = [] } = examples.get("folder-removed") ?? {};
  const [run] = runs;
  if (!run) throw new Error("There is no example without a folder.");
  const button = renderToStaticMarkup(<TakePath run={run} paths={1} onTaken={() => undefined} />);
  expect(button).toContain('disabled=""');
  expect(button).toContain("You removed its folder, so it cannot be merged any more.");
  expect(folderSentence(runs, run, ["a file"])).toBe(
    "Finished. You removed its folder, so it cannot be merged any more.",
  );
});
