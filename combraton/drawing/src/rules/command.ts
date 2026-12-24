// The rule about how a command looks. A person reads it before it runs, so it must show all it does.
import { called } from "../words.ts";
import { at, type Rule } from "./rule.ts";

// Signs that control, turn or join others, spaces of another width, and fillers that look empty.
const unseen = /(?![\n\t ])[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Z}\p{Default_Ignorable_Code_Point}\u2800]/u;
// Eight empty lines are nine line breaks in a row.
const wideGap = /[ \t]{9}|\n(?:[ \t]*\n){9}/;

/** 18. A command shows everything that it does. It came last, so it stands after the reading rules. */
export const commandInSight: Rule = {
  number: 18,
  sentence:
    "A command shows everything that it does. It has no signs that nobody can see, and at most 8 spaces or empty lines in a row.",
  check: ({ steps }) =>
    steps.flatMap((step) => {
      if (step.kind !== "check") return [];
      const name = called(step, steps);
      if (unseen.test(step.command)) {
        const text = `${name} has a sign in its command that nobody can see. Write the command again by hand.`;
        return [at(step, text)];
      }
      if (!wideGap.test(step.command)) return [];
      return [
        at(
          step,
          `${name} has a wide gap in its command, and what comes after it is easy to miss. Leave at most 8 spaces or empty lines in a row.`,
        ),
      ];
    }),
};
