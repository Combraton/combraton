import { builtInTemplates } from "@combraton/drawing";
import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { commandsPlain } from "../../examples/command-html.ts";
import { TemplateForm, WayCards } from "./template-choice.tsx";

const [template] = builtInTemplates;

const form = (values: Readonly<Record<string, string>>) =>
  template
    ? commandsPlain(
        renderToStaticMarkup(
          <TemplateForm template={template} values={values} onChange={() => undefined} />,
        ),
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

  it("puts an agent first, and shows every template with its picture, also once one is chosen", () => {
    const cards = (chosenId: string | null) =>
      renderToStaticMarkup(
        <WayCards
          templates={builtInTemplates}
          chosenId={chosenId}
          onAgent={() => undefined}
          onTemplate={() => undefined}
        />,
      );
    expect(cards(null)).toMatch(/checked=""[^>]*>.*Draw it for me/);
    for (const chosenId of [null, "build-then-review"]) {
      expect(cards(chosenId).match(/type="radio"/g)).toHaveLength(builtInTemplates.length + 1);
      expect(cards(chosenId).match(/<svg/g)).toHaveLength(builtInTemplates.length + 1);
    }
  });
});
