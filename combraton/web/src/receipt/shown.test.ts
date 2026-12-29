import { describe, expect, it } from "@effect/vitest";

import { firstReceipt } from "../../examples/compare-data.ts";
import { shownLines, shownReceipt } from "./shown.ts";

const key = [
  "-----BEGIN PRIVATE KEY-----",
  "MIIEvQIBADANBgkqhkiG9w0BAQEFAASC",
  "BKcwggSjAgEAAoIBAQC7",
  // The last line of a key is short, and alone it looks like nothing.
  "qLmNoPq==",
  "-----END PRIVATE KEY-----",
];
const text = `Use this key.\n${key.join("\n")}\nThen build it.`;

describe("a key that goes over several lines", () => {
  it("is hidden as a whole, and the lines around it stay lines", () => {
    const lines = shownLines(text).split("\n");
    expect(lines[0]).toBe("Use this key.");
    expect(lines.at(-1)).toBe("Then build it.");
    for (const line of key) expect(shownLines(text)).not.toContain(line);
  });

  it("is hidden in what was asked and in the notes of a receipt", () => {
    const [note] = firstReceipt.decisions;
    if (!note) throw new Error("The receipt has no note.");
    const shown = shownReceipt({ ...firstReceipt, asked: text, decisions: [{ ...note, text }] });
    for (const line of key) expect(JSON.stringify(shown)).not.toContain(line);
  });
});
