import type { MemoryRow } from "@combraton/drawing/views";
import { expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { fakeHost } from "../../examples/fake-host.tsx";
import { HostContext } from "../host.ts";
import { NoteBody } from "./note-body.tsx";

const at = "2026-12-24T10:00:00.000Z";
const nowhere = { workId: null, runId: null, stepId: null, chatId: null };

/** The words below a note that was saved and used at this time. */
const wordsOf = (time: string, change: Partial<MemoryRow> = {}) => {
  const { runId: _run, ...place } = nowhere;
  const memory: MemoryRow = {
    memoryId: "a",
    kind: "decision",
    text: "Round tax down.",
    by: "person",
    confirmed: true,
    maybeOutdated: false,
    changedFiles: [],
    files: ["src/tax.ts"],
    savedAt: time,
    source: nowhere,
    uses: [{ how: "given", by: "codex", at: time, ...place }],
    ...change,
  };
  const page = renderToStaticMarkup(
    <HostContext value={fakeHost(() => undefined)}>
      <NoteBody memory={memory} rows={[]} isNew={false} doing={false} onStillTrue={() => {}} />
    </HostContext>,
  );
  return page.replace(/<[^>]*>/g, "|").replace(/\|+/g, "|");
};

it("a note says when it was saved and when it was used", () => {
  const words = wordsOf(at);
  expect(words).toContain("|on Dec 24, 2026|");
  expect(words).toContain("|Dec 24, 2026 · About |src/tax.ts|");
});

it("a note whose times cannot be read stands there without them", () => {
  for (const time of ["", "soon"]) {
    const words = wordsOf(time);
    expect(words).toContain("Round tax down.");
    expect(words).toContain("|About |src/tax.ts|");
    expect(words).not.toMatch(/\|on|·[^A-Za-z]*About|Invalid|NaN/);
    expect(wordsOf(time, { files: [] })).toMatch(/Written by you\|·\|[^·]*$/);
  }
});
