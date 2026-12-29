// The files under a result, as a person and a screen reader get them.
import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { fakeHost } from "../../examples/fake-host.tsx";
import { HostContext } from "../host.ts";
import { ProjectFiles, ToldFiles } from "./result-files.tsx";

const key = ["sk", "ant", "Zq7Vn2KdLw9XbTr4Yc8M"].join("-");
const show = (part: React.ReactNode) =>
  renderToStaticMarkup(<HostContext value={fakeHost(() => undefined)}>{part}</HostContext>);

describe("a key in the name of a file", () => {
  it("is hidden in the project, also for a screen reader", () => {
    const lines = { added: 1, removed: 0 };
    const about = { steps: ["build"], isBeingWritten: false, changedAt: null };
    const file = { path: `notes/${key}.md`, how: "added", ...lines, ...about } as const;
    const place = { kind: "project", folder: "/code/fernpost" } as const;
    const files = { runId: "run-1", place, files: [file], count: 1, ...lines };
    const html = show(<ProjectFiles files={files} onAll={() => undefined} />);
    expect(html).toMatch(/aria-label="[^"]*: notes\//);
    expect(html).not.toContain(key);
  });

  it("is hidden outside of it, also for a screen reader", () => {
    const file = {
      path: `~/notes/${key}.md`,
      what: "",
      stepId: "build",
      name: "Build",
      state: "there",
      opens: `/home/ana/notes/${key}.md`,
      kind: "file",
      size: 12,
      changedAt: null,
      changedSinceStart: null,
    } as const;
    const html = show(
      <ToldFiles result={{ runId: "run-1", answer: null, open: [], files: [file] }} />,
    );
    expect(html).toMatch(/aria-label="[^"]*: ~\/notes\//);
    expect(html).not.toContain(key);
  });
});
