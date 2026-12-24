import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { firstReceipt, firstRun, secondReceipt, secondRun } from "../../examples/compare-data.ts";
import { compare } from "../../examples/compare.ts";
import { callsOf } from "../../examples/fake-server.ts";
import { CallsContext } from "../calls.ts";
import { textToCopy, unfinished } from "./account.ts";
import { Sections } from "./sections.tsx";
import { ClashNote, MergedNote, TakeQuestion } from "./take-notes.tsx";
import { costWords, timeWords } from "./words.ts";

const nothing = () => undefined;
const noChoice = new Map<string, boolean>();

const early = compare.works.find((work) => work.workId === "receipt-ended-early")?.runs[0];
if (!early) throw new Error("There is no run that ended early.");

describe("cost and time", () => {
  it("say what no agent reported", () => {
    expect(costWords({ cost: null, costMissingFor: ["claude"] })).toBe("Not reported");
    expect(costWords({ cost: 1.24, costMissingFor: ["codex"] })).toBe(
      "$1.24, without Codex, which did not report it",
    );
    expect(costWords({ cost: 0.001, costMissingFor: [] })).toBe("Less than $0.01");
    expect([20_000, 60_000, 3_900_000].map(timeWords)).toEqual([
      "Less than a minute",
      "1 minute",
      "1 h 5 min",
    ]);
  });
});

const sections = (receipt = firstReceipt, run = firstRun) =>
  renderToStaticMarkup(
    <CallsContext value={callsOf("done")}>
      <Sections receipt={receipt} run={run} decided={noChoice} onDecided={nothing} />
    </CallsContext>,
  );

describe("the receipt", () => {
  it("has every part, and the person's answer under the decisions", () => {
    const html = sections();
    const titles = [...html.matchAll(/<h3[^>]*>([^<]*)<\/h3>/g)].map((found) => found[1]);
    expect(titles).toEqual([
      "Asked",
      "Done",
      "Proved",
      "Not proved",
      "Decisions",
      "Notes from the agents",
      "Cost and time",
    ]);
    const decisions = html.slice(html.indexOf(">Decisions<"));
    expect(decisions).toContain("You chose &quot;6 hours&quot;.");
    expect(html.slice(0, html.indexOf(">Proved<"))).not.toContain("You chose");
  });

  it("says of each note who wrote it and that it is not confirmed", () => {
    const html = sections();
    expect(html).toMatch(/Codex(<!-- -->)? wrote this\. (<!-- -->)?Not confirmed\./);
    expect(html).toContain("Keep all");
    expect(sections({ ...firstReceipt, decisions: [] })).toContain("No agent wrote a note.");
  });

  it("is honest about a run that was given up", () => {
    expect(unfinished(early)).toEqual([
      '"Build the retry queue" was stopped.',
      '"Review the change" did not run.',
    ]);
    const html = sections({ ...firstReceipt, proved: [] }, early);
    expect(html).toContain("Nothing. No command passed.");
    expect(html).toContain("was stopped.");
    expect(html).not.toContain("text-success");
  });

  it("marks on the second path what was taken over", () => {
    const html = sections(secondReceipt, secondRun());
    expect(html).toContain("Taken over from the first path.");
    expect(html).toContain("Only the steps this path ran itself.");
  });
});

describe("the text to copy", () => {
  it("reads for somebody who was not there", () => {
    const text = textToCopy(secondReceipt, { run: secondRun(), paths: 2, decided: noChoice });
    expect(text.split("\n")[0]).toBe('Second path. Finished. "Notification tests" passed.');
    expect(text).toContain('Your note: "No new table. Keep it on the parcel."');
    expect(text).toContain("(taken over from the first path)");
    expect(text).toContain("- Notification tests: 36 tests passed. (npm test -- notify)");
    expect(text).toContain("not confirmed by you");
  });

  it("follows what the person kept and dropped", () => {
    const decided = new Map([
      ["memory-1", true],
      ["memory-2", false],
    ]);
    const text = textToCopy(firstReceipt, { run: firstRun, paths: 1, decided });
    expect(text).toContain("Mark a message as sending before the send. (by Codex)");
    expect(text).not.toContain("kept in memory");
  });

  it("names what a run that was given up did not do", () => {
    const text = textToCopy(firstReceipt, { run: early, paths: 1, decided: noChoice });
    expect(text).toContain('- "Review the change" did not run.');
  });
});

describe("before a merge", () => {
  const question = (notProved: readonly string[]) =>
    renderToStaticMarkup(
      <TakeQuestion
        files={["a.ts", "b.ts"]}
        notProved={notProved}
        paths={2}
        off={false}
        onMerge={nothing}
        onCancel={nothing}
      />,
    );

  it("lists what is not proved, and the button says that it merges with it", () => {
    const html = question(["The tests did not run.", "Nobody opened the page."]);
    expect(html).toContain("The tests did not run.");
    expect(html).toContain("Nobody opened the page.");
    expect(html).toContain("Merge with 2 things not proved");
    expect(html).toContain("The changes are not committed.");
    expect(question(["One."])).toContain("Merge with 1 thing not proved");
    expect(question([])).toContain("Merge into your folder");
  });

  it("says after a clash that nothing was touched, and which files are in the way", () => {
    const html = renderToStaticMarkup(<ClashNote files={["src/send.ts"]} onClose={nothing} />);
    expect(html).toContain("nothing in your folder was touched");
    expect(html).toContain("src/send.ts");
  });

  it("says after a merge where older files are, only when there are some", () => {
    const note = (kept: string | null) =>
      renderToStaticMarkup(
        <MergedNote path="second" paths={2} result={{ result: "merged", files: ["a.ts"], kept }} />,
      );
    expect(note("/kept/here")).toContain("/kept/here");
    expect(note(null)).not.toContain("saved once more");
    expect(note(null)).toContain("The first path stays and can still be read.");
  });
});
