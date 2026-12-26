import type { Problem } from "./check.ts";

/** What a text holds: something for `checkWorkflow`, or the reason why there is nothing. */
export type ReadText =
  | { readonly found: true; readonly input: unknown }
  | { readonly found: false; readonly problem: Problem };

const nothing = (text: string): ReadText => ({
  found: false,
  problem: { rule: 0, level: "mustFix", stepId: null, text },
});

function parse(text: string): ReadText {
  try {
    return { found: true, input: JSON.parse(text) as unknown };
  } catch {
    return nothing("The drawing in this text is cut off or not written as correct JSON.");
  }
}

// Where the object that opens at `start` closes, or -1. Signs inside of texts do not count.
function endOfObject(text: string, start: number): number {
  let depth = 0;
  let inText = false;
  for (let index = start; index < text.length; index += 1) {
    const sign = text[index];
    if (inText && sign === "\\") index += 1;
    else if (sign === '"') inText = !inText;
    else if (!inText && sign === "{") depth += 1;
    else if (!inText && sign === "}") {
      depth -= 1;
      if (depth === 0) return index + 1;
    }
  }
  return -1;
}

const looksLikeADrawing = (input: unknown) =>
  typeof input === "object" && input !== null && ("steps" in input || "format" in input);

// A text with more objects than this before its drawing is no answer to our question.
const MOST_TRIES = 50;
// Each try reads up to the end of the text again. For a very long text there are fewer tries.
const MOST_SIGNS = 10_000_000;

/**
 * Finds the drawing in an agent's answer, a file or a pasted text: alone, in a code block, or with
 * words around it. It does not check it. Give `input` to `checkWorkflow`.
 */
export function readWorkflowText(text: string): ReadText {
  const whole = parse(text.trim());
  if (whole.found) return whole;
  let broken: ReadText | null = null;
  let start = text.indexOf("{");
  const mostTries = Math.min(MOST_TRIES, Math.ceil(MOST_SIGNS / (text.length + 1)));
  for (let tries = 0; start >= 0 && tries < mostTries; tries += 1) {
    const end = endOfObject(text, start);
    const read = parse(text.slice(start, end < 0 ? text.length : end));
    if (read.found && looksLikeADrawing(read.input)) return read;
    // Only a broken object that names steps is worth to be told about.
    if (!read.found && /"steps"/.test(text.slice(start, end < 0 ? text.length : end)))
      broken ??= read;
    start = text.indexOf("{", read.found ? end : start + 1);
  }
  return broken ?? nothing("There is no drawing in this text.");
}
