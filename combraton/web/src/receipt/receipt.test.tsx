import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { firstReceipt, firstRun, secondReceipt, secondRun } from "../../examples/compare-data.ts";
import { compare } from "../../examples/compare.ts";
import { callsOf } from "../../examples/fake-server.ts";
import { CallsContext } from "../calls.ts";
import { textToCopy } from "./account.ts";
import { Sections } from "./sections.tsx";
import { ClashNote, MergedNote } from "./take-notes.tsx";

const nothing = () => undefined;
const noChoice = new Map<string, boolean>();

const early = compare.works.find((work) => work.workId === "receipt-ended-early")?.runs[0];
if (!early) throw new Error("There is no run that ended early.");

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

  it("is honest about a run that was given up, with the server's list and nothing added", () => {
    const notProved = ['"Build the retry queue" was stopped.', '"Review the change" did not run.'];
    const html = sections({ ...firstReceipt, proved: [], notProved }, early);
    expect(html).toContain("Nothing. No command passed.");
    expect(html.match(/was stopped\./g)).toHaveLength(1);
    expect(html).not.toContain("text-success");
  });

  it("shows signs in names of files and in commands", () => {
    const html = sections({
      ...firstReceipt,
      files: ["src/\u202Est.exe"],
      proved: [{ name: "Tests", command: "npm\u202E test", line: "ok" }],
    });
    expect(html).toContain("src/&lt;U+202E&gt;st.exe");
    expect(html).toContain("npm&lt;U+202E&gt; test");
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
    expect(text).toContain("not confirmed)");
    expect(text).not.toContain("by you");
    expect(text).toContain("Only the steps this path ran itself are counted.");
    expect(text).toContain('Decisions\n- Decided: How long to try: You chose "6 hours".\n');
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
});

describe("after a merge or a clash", () => {
  it("says after a clash that nothing was touched, and which files are in the way", () => {
    const html = renderToStaticMarkup(<ClashNote files={["src/send.ts"]} onClose={nothing} />);
    expect(html).toContain("nothing in your folder was touched");
    expect(html).toContain("src/send.ts");
  });

  it("says after a merge where older files are, only when there are some", () => {
    const note = (kept: string | null) =>
      renderToStaticMarkup(
        <MergedNote
          path="second"
          paths={2}
          result={{ result: "merged", files: ["a.ts"], kept }}
          takeFocus
        />,
      );
    expect(note("/kept/here")).toContain("/kept/here");
    expect(note(null)).not.toContain("saved once more");
    expect(note(null)).toContain("The first path stays and can still be read.");
  });
});
