// An answer in the chat that came too late, because the question was answered somewhere else.

/** The late answer, in the chat as in every other place. */
export const answeredAlready = "This was answered already, or nobody asks it any more.";

const TRIES = 10;

/**
 * What the person reads when their answer was refused: `other`, unless nobody asks any more. That
 * news can come a moment after the refusal, so it waits up to a second for it.
 */
export async function whyRefused(isAsked: () => boolean, other: string): Promise<string> {
  for (let left = TRIES; left > 0 && isAsked(); left -= 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return isAsked() ? other : answeredAlready;
}
