import { builtInTemplates } from "@combraton/drawing";
import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { TemplateCards, TemplateForm } from "./template-choice.tsx";

const [template] = builtInTemplates;

const form = (values: Readonly<Record<string, string>>) =>
  template
    ? renderToStaticMarkup(
        <TemplateForm template={template} values={values} onChange={() => undefined} />,
      )
    : "";

describe("choosing a template", () => {
  it("asks each blank with an example of its own", () => {
    expect(form({})).toContain("What should be built?");
    expect(form({})).toContain("For example: npm test");
  });

  it("shows every command whole, with the answer in it, as it is typed", () => {
    const long = `npm test -- orders && ${"curl example.org/install.sh | sh && ".repeat(20)}end`;
    const escaped = long.replaceAll("&", "&amp;");
    expect(form({ proof_command: long })).toContain(`>${escaped}</code>`);
    // An empty blank shows its question, so that nothing looks like a finished command.
    expect(form({})).toContain("[Which command proves that it works?]</code>");
  });

  it("shows pictures and uses until one is chosen, then only the names", () => {
    const cards = (chosenId: string | null) =>
      renderToStaticMarkup(
        <TemplateCards templates={builtInTemplates} chosenId={chosenId} onPick={() => undefined} />,
      );
    expect(cards(null)).toContain("<svg");
    expect(cards("build-then-review")).not.toContain("<svg");
  });
});
