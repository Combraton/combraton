import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { fakeHost } from "../../examples/fake-host.tsx";
import { callsOf } from "../../examples/fake-server.ts";
import { CallsContext } from "../calls.ts";
import { HostContext } from "../host.ts";
import { RulesEditor } from "./drawing-rules-page.tsx";

const editor = (rules: string) =>
  renderToStaticMarkup(
    <HostContext value={fakeHost(() => undefined)}>
      <CallsContext value={callsOf("rules")}>
        <RulesEditor projectId="pickup" rules={rules} />
      </CallsContext>
    </HostContext>,
  );

describe("the drawing rules", () => {
  it("shows the saved text in a named field, with two examples", () => {
    const page = editor("Always run npm test.");
    expect(page).toContain("Your rules for drawings in this project");
    expect(page).toContain("Always run npm test.</textarea>");
    expect(page.split("<li>")).toHaveLength(3);
  });

  it("has nothing to save until the text changes", () => {
    expect(editor("")).toMatch(/disabled=""[^>]*>Save/);
    expect(editor("")).not.toContain("Not saved yet.");
  });
});
