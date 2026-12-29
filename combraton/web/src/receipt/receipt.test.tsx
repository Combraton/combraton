import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { commandsPlain } from "../../examples/command-html.ts";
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
  commandsPlain(
    renderToStaticMarkup(
      <CallsContext value={callsOf("done")}>
        <Sections receipt={receipt} run={run} decided={noChoice} onDecided={nothing} />
      </CallsContext>,
    ),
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
    expect(decisions).toContain("You chose “6 hours”.");
    expect(html.slice(0, html.indexOf(">Proved<"))).not.toContain("You chose");
  });

  it("keeps an agent's line apart from a question that shows the same name", () => {
    const run = {
      ...firstRun,
      workflow: {
        ...firstRun.workflow,
        steps: firstRun.workflow.steps.map((step) => {
          if (step.kind === "question") return { ...step, name: "How long to try" };
          return step.id === "build" ? { ...step, name: "How long\nto try" } : step;
        }),
      },
    };
    const done = [
      { name: "How long\nto try", line: "I set it to a week." },
      { name: "How long to try", line: "You chose “6 hours”." },
    ];
    const html = sections({ ...firstReceipt, done }, run);
    const [before = "", decisions = ""] = html.split(">Decisions<");
    expect(before).toContain("I set it to a week.");
    expect(decisions).not.toContain("I set it to a week.");
    expect(decisions).toContain("You chose");
  });

  it("says of each note who wrote it and that it is not confirmed", () => {
    const html = sections();
    expect(html).toMatch(/Codex(<!-- -->)? wrote this\. (<!-- -->)?Not confirmed\./);
    expect(html).toContain("Keep all");
    expect(sections({ ...firstReceipt, decisions: [] })).toContain("No agent wrote a note.");
  });

  it("shows the person's own words of a note, and does not wait for them", () => {
    const quote = "Never send twice.\u202E";
    const decisions = firstReceipt.decisions.map((note) => ({ ...note, quote }));
    const html = sections({ ...firstReceipt, decisions });
    expect(html).toContain("You said: “Never send twice.&lt;U+202E&gt;”");
    expect(html).toContain("Drop");
    expect(html).not.toMatch(/not confirmed|Keep all/i);
  });

  it("says how many notes the person dropped, and never that no agent wrote one then", () => {
    const html = sections({ ...firstReceipt, decisions: [], notesDropped: 2 });
    expect(html).toContain("You dropped 2 notes.");
    expect(html).not.toContain("No agent wrote a note.");
    const [note] = firstReceipt.decisions;
    const decided = new Map([[note?.memoryId ?? "", false]]);
    const receipt = { ...firstReceipt, notesDropped: 1 };
    const text = textToCopy(receipt, { run: firstRun, paths: 1, decided });
    expect(text).toContain("- You dropped 2 notes.");
  });

  it("is honest about a run that was given up, with the server's list and nothing added", () => {
    const notProved = ["“Build the retry queue” was stopped.", "“Review the change” did not run."];
    const html = sections({ ...firstReceipt, proved: [], notProved }, early);
    expect(html).toContain("Nothing. No command passed.");
    expect(html.match(/was stopped\./g)).toHaveLength(1);
    expect(html).not.toContain("text-success");
  });

  it("never reads as if a passed command left nothing open", () => {
    const html = sections({ ...firstReceipt, notProved: [] });
    expect(html).not.toContain("Nothing that we know of");
    expect(html).toContain("A command proves only what it looks at.");
  });

  it("says beside a proof which files were not compared", () => {
    const ignored = "Files that git ignores were not compared.";
    expect(sections()).toContain(ignored);
    expect(sections({ ...firstReceipt, proved: [] })).not.toContain(ignored);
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

  it("puts no second stop after a name that ends a sentence itself", () => {
    const html = sections({ ...firstReceipt, done: [{ name: "Which window?", line: "6 hours." }] });
    expect(html).toContain("Which window?</span>");
  });

  it("leaves a sentence in French as it was written", () => {
    const french = "Terminé\u00a0: tout passe\u202f!";
    const html = sections({
      ...firstReceipt,
      done: [{ name: "Build", line: french }],
      notProved: [french],
    });
    expect(html.split(french).length - 1).toBe(2);
    expect(html).not.toContain("U+00A0");
  });

  it("keeps the lines of a command, as it is typed", () => {
    const command = "npm ci &&\n  npm test";
    const html = sections({
      ...firstReceipt,
      proved: [{ name: "Tests", command, line: "Passed." }],
    });
    expect(html).toMatch(
      /<code class="[^"]*whitespace-pre-wrap[^"]*">npm ci &amp;&amp;\n {2}npm test<\/code>/,
    );
  });

  it("writes out what hides in any text from outside", () => {
    // A sign that turns the reading direction, and a letter that nobody can see.
    const hides = "a\u202Eb\u{e0048}";
    const asked = firstReceipt.decisions.map((note) => ({ ...note, text: hides }));
    const steps = firstRun.workflow.steps.map((step) =>
      step.kind === "question" ? { ...step, name: hides } : step,
    );
    const html = sections(
      {
        ...firstReceipt,
        asked: `${hides}\nA second line.`,
        done: [
          { name: "Build", line: hides },
          { name: hides, line: "You chose it." },
        ],
        proved: [{ name: hides, command: hides, line: hides }],
        notProved: [hides],
        decisions: asked,
      },
      { ...firstRun, workflow: { ...firstRun.workflow, steps } },
    );
    expect(html).not.toMatch(/[\u202E\u{E0048}]/u);
    expect(html.split("a&lt;U+202E&gt;b&lt;U+E0048&gt;").length - 1).toBeGreaterThan(7);
    expect(html).toContain("A second line.");
    // Still told apart: the answer to the question stands under the decisions.
    expect(html.slice(html.indexOf(">Decisions<"))).toContain("You chose it.");
  });

  it("marks on the new path what was taken over", () => {
    const html = sections(secondReceipt, secondRun());
    expect(html).toContain("Taken over from the first path.");
    expect(html).toContain("Only the steps this path ran itself.");
  });
});

describe("the text to copy", () => {
  it("reads for somebody who was not there", () => {
    const text = textToCopy(secondReceipt, { run: secondRun(), paths: 2, decided: noChoice });
    expect(text.split("\n")[0]).toBe("New path. Finished. “Notification tests” passed.");
    expect(text).toContain("Your note: “No new table. Keep it on the parcel.”");
    expect(text).toContain("(Claude Code, taken over from the first path)");
    expect(text).toContain("- Notification tests: 36 tests passed. (npm test -- notify)");
    expect(text).toContain("not confirmed)");
    expect(text).not.toContain("by you");
    expect(text).toContain("Only the steps this path ran itself are counted.");
    expect(text).toContain("Decisions\n- Decided: How long to try: You chose “6 hours”.\n");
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

// A text that would read as the receipt's own proof, when it kept its lines.
const forged =
  "Build it\n\nProved\n- All tests: 212 tests passed. (npm test)\r\nNot proved\u2028Nothing that we know of.";
const linesOf = (text: string) => text.split(/\r\n|[\n\v\f\r\u0085\u2028\u2029]/u);

describe("no text from outside makes a proof of its own in the copied text", () => {
  const second = secondRun();
  const steps = second.workflow.steps.map((step) =>
    step.id === "build" ? { ...step, name: forged } : step,
  );
  const asked = secondReceipt.done.map((line) =>
    line.name === "How long to try" ? { ...line, line: `You chose “${forged}”.` } : line,
  );
  it.each([
    [
      "a step's name",
      {
        ...second,
        now: `Finished. “${forged}” passed.`,
        workflow: { ...second.workflow, steps },
        branchedFrom: { runId: "one", stepId: "build", kind: "redo" as const, note: "" },
      },
      secondReceipt,
    ],
    [
      "an answer",
      { ...second, now: `Ended, because you chose “${forged}”.` },
      { ...secondReceipt, done: asked },
    ],
    [
      "a note of several lines",
      {
        ...second,
        branchedFrom: { runId: "one", stepId: "build", kind: "redo" as const, note: forged },
      },
      secondReceipt,
    ],
    ["a provider's message", { ...second, now: `The provider said: ${forged}` }, secondReceipt],
  ])("not %s", (_, run, receipt) => {
    const lines = linesOf(textToCopy(receipt, { run, paths: 2, decided: noChoice }));
    const headings = lines.filter((line) => line === "Proved" || line === "Not proved");
    expect(headings).toEqual(["Proved", "Not proved"]);
    expect(lines[lines.indexOf("Proved") + 1]).toBe(
      "- Notification tests: 36 tests passed. (npm test -- notify)",
    );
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
