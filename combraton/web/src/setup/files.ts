/**
 * What git ignores, and then what was chosen before and git no longer lists: without a box of its
 * own a file would stay chosen for good.
 */
export const filesToChoose = (
  ignored: readonly string[],
  chosenBefore: readonly string[] | undefined,
): readonly string[] => [...new Set([...ignored, ...(chosenBefore ?? [])])];
