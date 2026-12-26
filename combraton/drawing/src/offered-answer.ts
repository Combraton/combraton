// How an answer that an agent offers to its own question is shown.
import { showSigns } from "./signs.ts";

// Claude Code is told to end the label of the answer that it would take like this.
const SUGGESTED = /\s*\(recommended\)\s*$/i;

/**
 * An offered answer as its button shows it, with its hidden signs. The answer that goes back is
 * always `say` itself, word for word.
 */
export function offeredWords(say: string): {
  readonly words: string;
  readonly isSuggested: boolean;
} {
  const words = say.replace(SUGGESTED, "");
  const isSuggested = words !== say && words.trim() !== "";
  return { words: showSigns(isSuggested ? words : say), isSuggested };
}
