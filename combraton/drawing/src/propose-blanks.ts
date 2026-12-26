// A workflow that ran holds fixed names. This finds those that may differ the next time, so that the
// person can make a template of it.
import { blanksOfStep, changeStepTexts } from "./blanks.ts";
import type { Blank, Step, Workflow } from "./workflow.ts";

/** One fixed text that could become a blank. Only the person knows whether it should. */
export interface ProposedBlank {
  readonly blank: Blank;
  /** What stands in the steps now, word for word. */
  readonly text: string;
}

const MOST_PROPOSED = 12;
// Longer texts are cut before they are searched. No name is that far down.
const MOST_READ = 20_000;

const inQuotes = /[“"`]([^“”"`\n]{2,60})[”"`]/g;
const files =
  /(?<![\w./@-])(?:[\w@-]{1,60}\/){0,8}[\w@-][\w.@-]{0,60}\.[a-z][a-z0-9]{0,4}(?!\w|\.\d)/g;
const versions = /(?<![\w.])v?\d{1,5}(?:\.\d{1,5}){1,3}(?!\w|\.\d)/g;

const textsOf = (step: Step): readonly string[] => {
  const texts: string[] = [];
  changeStepTexts(step, (text) => {
    texts.push(text.slice(0, MOST_READ));
    return text;
  });
  return texts;
};

const hasBlank = (text: string) => text.includes("{{") || text.includes("}}");

const asId = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);

/** What was found, by its text. The first finding of a text says what to ask for it. */
type Found = Map<string, { readonly id: string; readonly ask: string }>;

function findNames(found: Found, text: string): void {
  const add = (name: string, id: string, ask: string) => {
    if (!hasBlank(name) && !found.has(name)) found.set(name, { id, ask });
  };
  for (const [version] of text.matchAll(versions)) add(version, "version", "Which version?");
  for (const [file] of text.matchAll(files)) add(file, "file", `Which file, instead of ${file}?`);
  for (const [, name = ""] of text.matchAll(inQuotes)) {
    add(name.trim(), asId(name) || "name", `What stands here instead of “${name.trim()}”?`);
  }
}

/**
 * The fixed names in a workflow that may differ the next time: its commands, then versions, files and
 * what stands in quotes. They are only proposed. `withBlanks` puts in those that the person picked.
 */
export function proposeBlanks({ steps, blanks }: Workflow): readonly ProposedBlank[] {
  const found: Found = new Map();
  for (const step of steps) {
    if (step.kind !== "check" || step.command.trim() === "" || hasBlank(step.command)) continue;
    if (found.has(step.command)) continue;
    const ask = `Which command is right for “${step.name}”?`;
    found.set(step.command, { id: `${asId(step.name) || "check"}_command`, ask });
  }
  for (const step of steps) {
    if (step.kind !== "check") for (const text of textsOf(step)) findNames(found, text);
  }
  const taken = new Set(blanks.map(({ id }) => id));
  return [...found].slice(0, MOST_PROPOSED).map(([text, { id, ask }]) => {
    let free = id;
    for (let number = 2; taken.has(free); number += 1) free = `${id}_${number}`;
    taken.add(free);
    return { text, blank: { id: free, ask, example: text } };
  });
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The same workflow with these fixed texts as blanks, wherever they stand as a whole word. A command
 * changes only when all of it was picked: a shell would run whatever stands in a part of it. A text
 * that stands only inside a longer one that was picked too becomes no blank of its own.
 */
export function withBlanks(workflow: Workflow, picked: readonly ProposedBlank[]): Workflow {
  const ids = new Map(picked.map(({ text, blank }) => [text, blank.id]));
  // The longest first, so that a file is found before its folder.
  const longest = [...ids.keys()].toSorted((one, other) => other.length - one.length);
  if (longest.length === 0) return workflow;
  // What is a blank already is matched too, and stays as it is.
  const names = new RegExp(
    `\\{\\{[^{}]*\\}\\}|(?<![\\p{L}\\p{N}_])(?:${longest.map(escaped).join("|")})(?![\\p{L}\\p{N}_])`,
    "gu",
  );
  const change = (text: string) =>
    text.replace(names, (name) => (ids.has(name) ? `{{${ids.get(name)}}}` : name));
  const steps = workflow.steps.map((step) => {
    const changed = changeStepTexts(step, change);
    if (step.kind !== "check" || changed.kind !== "check") return changed;
    const id = ids.get(step.command);
    return { ...changed, command: id === undefined ? step.command : `{{${id}}}` };
  });
  const used = new Set(steps.flatMap((step) => [...blanksOfStep(step)]));
  const added = picked.map(({ blank }) => blank).filter(({ id }) => used.has(id));
  return { ...workflow, blanks: [...workflow.blanks, ...added], steps };
}
