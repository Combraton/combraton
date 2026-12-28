import { capital } from "./words.ts";

/** What the name of a model is looked up in: the list of its agent. `null` means that it has no name there. */
export type NamedModels = readonly {
  readonly model: string;
  readonly name: string | null;
  /** How hard it can think, the least first. Missing when nobody knows. */
  readonly efforts?: readonly { readonly effort: string; readonly name: string }[];
}[];

const families = /^(?:claude|gpt|gemini|minimax|deepseek)-\w/i;
// Who hosts the model, how much it reads at once, and the day it was made.
const before = /^.*(?:\/|(?=claude-))/;
const behind = /(?:\[[^\]]*\]|@.*|-\d{8}|-v\d+(?::\d+)?)+$/;
const levels: Readonly<Record<string, string>> = {
  low: "(Low)",
  medium: "(Medium)",
  high: "(High)",
  xhigh: "(Extra High)",
};

// A name that a person gave a model of their own says more to them than anything made from it.
function nameFromId(id: string): string {
  const plain = id.replace(before, "").replace(behind, "");
  if (!families.test(plain)) return id;
  const [family = "", ...words] = plain.replace(/-(\d{1,2})-(\d{1,2})(?=-|$)/, "-$1.$2").split("-");
  const rest = words.map((word) => levels[word] ?? capital(word)).join(" ");
  return family.toLowerCase() === "gpt" ? `GPT-${rest}` : `${capital(family)} ${rest}`;
}

/**
 * What a person reads for a model: its name in the list of its agent, else a readable one made from its
 * id. Every screen and every sentence asks here, so that nobody sees "claude-sonnet-5-6".
 */
export const modelName = (model: string, listed: NamedModels = []): string => {
  const name = listed.find((one) => one.model === model)?.name;
  return name && name !== model ? name : nameFromId(model);
};

/** The same in a list to choose from, with the id behind it when another model there has this name too. */
export const modelNameAmong = (model: string, listed: NamedModels): string => {
  const name = modelName(model, listed);
  const isTwice = listed.some(
    (one) => one.model !== model && modelName(one.model, listed) === name,
  );
  return isTwice ? `${name} (${model})` : name;
};
