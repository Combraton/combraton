import type { Problem } from "@combraton/drawing";
import { CheckIcon, TriangleAlertIcon, XIcon } from "lucide-react";

import { problemKey } from "../edit/checks.ts";
import { Button } from "../parts/button.tsx";
import { Dialog } from "../parts/dialog.tsx";
import { resultsOf, type RuleResult } from "./rule-list.ts";

// A tick is not green here: green is only for a command that passed.
const signs = {
  met: { Icon: CheckIcon, look: "text-muted-foreground", word: "Yes: " },
  broken: { Icon: XIcon, look: "text-error", word: "Broken: " },
  look: { Icon: TriangleAlertIcon, look: "text-warning-foreground", word: "Worth a look: " },
};

function Rule({ sentence, problems }: RuleResult) {
  const isBroken = problems.some(({ level }) => level === "mustFix");
  const { Icon, look, word } = signs[problems.length === 0 ? "met" : isBroken ? "broken" : "look"];
  return (
    <li className="flex items-start gap-2.25 py-[3px] text-[0.84375rem]">
      <Icon aria-hidden className={`mt-0.5 size-4 shrink-0 ${look}`} />
      <span className="min-w-0 wrap-anywhere">
        <span className="sr-only">{word}</span>
        {sentence}
        {problems.map((problem) => (
          <span key={problemKey(problem)} className={`block text-[0.8125rem] ${look}`}>
            {problem.text}
          </span>
        ))}
      </span>
    </li>
  );
}

function Group({
  title,
  results,
}: {
  readonly title: string;
  readonly results: readonly RuleResult[];
}) {
  return (
    <section>
      <h3 className="mt-0.5 mb-1.5 text-[0.8125rem] font-semibold">{title}</h3>
      <ul>
        {results.map((result) => (
          <Rule key={result.number} {...result} />
        ))}
      </ul>
    </section>
  );
}

/** Every rule the checker ran, each met or not, and what no checker can say. */
export function RulesDialog({
  problems,
  onClose,
}: {
  readonly problems: readonly Problem[];
  readonly onClose: () => void;
}) {
  const { must, look } = resultsOf(problems);
  return (
    <Dialog title="What the checker proves" wide focusTitle={0} onClose={onClose}>
      <div className="flex min-h-0 flex-col gap-3 overflow-auto">
        <Group title="Must be right before it runs" results={must} />
        <Group title="Worth a look" results={look} />
        <p className="text-[0.8125rem] text-muted-foreground">
          The checker proves that the drawing is well formed. It cannot prove that it is a good plan
          for your goal. Read it before anything runs.
        </p>
      </div>
      <div className="flex justify-end">
        <Button onClick={onClose}>Close</Button>
      </div>
    </Dialog>
  );
}
