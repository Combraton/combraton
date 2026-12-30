import type { Receipt } from "@combraton/drawing/views";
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
        <Sections {...{ receipt, run }} decided={noChoice} onDecided={nothing} onPlace={nothing} />
      </CallsContext>,
    ),
  );

describe("the receipt", () => {
  it("has every part, and the person's answer under the decisions", () => {
    const html = sections();
    const titles = [...html.matchAll(/<h2[^>]*>([^<]*)<\/h2>/g)].map((found) => found[1]);
    expect(titles).toEqual([
      "Result",
      "Not proved",
      "Proved",
      "Asked",
      "Done",
      "Decisions",
      "Notes from the agents",
      "Cost and time",
    ]);
    const decisions = html.slice(html.indexOf(">Decisions<"));
    expect(decisions).toContain("You chose “6 hours”.");
    expect(html.slice(0, html.indexOf(">Decisions<"))).not.toContain("You chose");
  });

  it("has no result before the run is over, and then the files stand under what was done", () => {
    const html = sections(firstReceipt, { ...firstRun, state: "paused" });
    expect(html).not.toContain(">Result<");
    expect(html.slice(html.indexOf(">Done<"))).toMatch(/\d+ files? changed/);
    expect(sections()).not.toMatch(/\d+ files? changed/);
  });

  it("says of each line that is not proved who says so", () => {
    const html = sections({ ...firstReceipt, notProved: ["“Lint” did not run."] });
    const open = html.slice(html.indexOf(">Not proved<"), html.indexOf(">Proved<"));
    expect(open).toContain("“Lint” did not run.");
    expect(open).toContain("The app saw this in the run.");
    // What is true of every command stands under the list.
    expect(open).toMatch(/<\/ul><p[^>]*>A command proves only what it looks at\.<\/p>/);
  });

  it("shows no key, on the page and in the text", () => {
    const key = "sk-live-abcdefghijklmnop1234";
    const receipt: Receipt = {
      ...firstReceipt,
      asked: `Use ${key}.`,
      done: [{ name: "Build", line: `I used ${key}.` }],
      proved: [{ name: "Tests", command: `KEY=${key} npm test`, line: `ok ${key}` }],
      notProved: [`It printed ${key}.`],
      decisions: firstReceipt.decisions.map((note) => ({ ...note, text: key })),
    };
    expect(sections(receipt)).not.toContain(key);
    expect(textToCopy(receipt, { run: firstRun, paths: 1, decided: noChoice })).not.toContain(key);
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
    const receipt = {
      ...firstReceipt,
      files: ["src/\u202Est.exe"],
      proved: [{ name: "Tests", command: "npm\u202E test", line: "ok" }],
    };
    const html = sections(receipt, { ...firstRun, state: "paused" });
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
