import type { Template, Workflow } from "@combraton/drawing";

/** The sentence that says when to pick a template. Some were written with those words in them already. */
export const whenToUse = ({ useWhen }: Pick<Workflow, "useWhen">): string =>
  `Use it when: ${useWhen.replace(/^(pick|use) (this|it) when /i, "")}`;

const whose: Readonly<Record<Template["from"], string>> = {
  builtIn: "built in",
  yours: "yours",
  project: "shared with this project",
};

const counted = (count: number, one: string) => `${count} ${count === 1 ? one : `${one}s`}`;

/** What is in a template and whose it is: "2 agents, 1 check, 2 blanks · built in". */
export function whatIsInIt({ workflow, from }: Template): string {
  const checks = workflow.steps.filter(({ kind }) => kind === "check").length;
  const agents = workflow.steps.filter(({ kind }) => kind === "agent" || kind === "review").length;
  const parts = [
    counted(agents, "agent"),
    checks === 0 ? "no check" : counted(checks, "check"),
    ...(workflow.blanks.length > 0 ? [counted(workflow.blanks.length, "blank")] : []),
  ];
  return `${parts.join(", ")} · ${whose[from]}`;
}
