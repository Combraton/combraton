import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { fakeHost } from "../../examples/fake-host.tsx";
import { callsOf } from "../../examples/fake-server.ts";
import { CallsContext } from "../calls.ts";
import { HostContext } from "../host.ts";
import { RulesEditor } from "./drawing-rules.tsx";

const editor = (rules: string) =>
  renderToStaticMarkup(
    <HostContext value={fakeHost(() => undefined)}>
      <CallsContext value={callsOf("rules")}>
        <RulesEditor projectId="pickup" rules={rules} headingId="rules" />
      </CallsContext>
    </HostContext>,
  );

describe("the drawing rules", () => {
  it("shows the saved text in a field, and before there is any, two examples", () => {
    const page = editor("Always run npm test.");
    expect(page).toMatch(/<textarea[^>]*aria-labelledby="rules"/);
    expect(page).toContain("Always run npm test.</textarea>");
    expect(page).toMatch(/placeholder="For example:\n[^"]+\n[^"]+"/);
  });

  it("has nothing to save until the text changes", () => {
    expect(editor("")).toMatch(/disabled=""[^>]*>Save rules/);
    expect(editor("")).not.toContain("Not saved yet.");
  });
});
