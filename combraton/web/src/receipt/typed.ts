import { useWarnBeforeClose } from "../parts/warn-before-close.ts";
import type { BranchChoice } from "../compare/branch-dialog.tsx";
import type { BranchWords } from "../publish/keep-question.tsx";
import type { RequestWords } from "../publish/request-question.tsx";

/**
 * What the person typed in the questions of a receipt. It lives as long as the page of the receipt, so
 * that a question which was closed opens again with their words. Only what they changed is in it.
 */
export interface Typed {
  readonly keep: Partial<BranchWords>;
  readonly request: Partial<RequestWords>;
  readonly branch: BranchChoice;
}

/** Nothing picked and nothing written. */
export const noChoice: BranchChoice = { stepId: null, note: "" };

/** Where the page begins. */
export const nothingTyped: Typed = { keep: {}, request: {}, branch: noChoice };

/**
 * Makes the page ask before it closes while a question holds words of the person, also when it is
 * closed. `question` is what its button says. `null` stands for a question that nobody can open now.
 */
export function useWarnOfWords(question: string, words: readonly string[] | null): void {
  useWarnBeforeClose(
    words?.some((one) => one.trim() !== "") === true,
    `Your words in “${question}”`,
  );
}
