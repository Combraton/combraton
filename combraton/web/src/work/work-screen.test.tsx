import type { WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { fakeHost } from "../../examples/fake-host.tsx";
import { callsOf } from "../../examples/fake-server.ts";
import { works } from "../../examples/works.ts";
import { CallsContext } from "../calls.ts";
import { HostContext } from "../host.ts";
import { type PlainChat, plainChatWork } from "./plain-chat.ts";
import { plainDrawing } from "./reading.ts";
import { WorkScreen } from "./work-screen.tsx";

const html = (
  work: WorkView | undefined,
  stepId: string | null,
  plainChat?: PlainChat,
  page = plainDrawing.page,
) => {
  if (!work) throw new Error("There is no such example.");
  return renderToStaticMarkup(
    <HostContext value={fakeHost(() => undefined)}>
      <CallsContext value={callsOf(work.workId)}>
        <WorkScreen
          work={work}
          place={{ ...plainDrawing, page, stepId }}
          onPlace={() => undefined}
          problem={null}
          plainChat={plainChat ?? null}
        />
      </CallsContext>
    </HostContext>,
  );
};

describe("the page of a piece of work", () => {
  it("edits a chosen step before the first run, and shows its details after", () => {
    expect(html(works.get("draft"), "build")).toContain("What it is told");
    expect(html(works.get("draft"), "build")).not.toContain("What to see of this step");
    expect(html(works.get("done"), "build")).toContain("What to see of this step");
  });

  it("leads to the comparison only with two paths, and to the receipt only after the end", () => {
    const links = (name: string) =>
      ["Compare", "Receipt"].filter((word) => html(works.get(name), null).includes(word));
    expect(links("draft")).toEqual([]);
    expect(links("running")).toEqual([]);
    expect(links("done")).toEqual(["Receipt"]);
    expect(links("two-paths")).toEqual(["Compare", "Receipt"]);
  });

  // How many things wait is counted from the list of all work, which only a browser gets.
  it("leads to what needs the person from everywhere", () => {
    const top = (name: string, page = plainDrawing.page) => {
      const [, links = ""] = html(works.get(name), null, undefined, page).split("<nav");
      return links.split("</nav>")[0] ?? "";
    };
    expect(top("question")).toContain("Needs you");
    expect(top("done")).toContain("Needs you");
    expect(top("done", "needsYou")).toContain("Needs you");
  });

  it("says why Run is off while an agent draws", () => {
    const draft = works.get("draft");
    if (!draft) throw new Error("There is no example draft.");
    const drawnBy = { agent: "claude", isDrawing: true, chatId: null, startedAt: "" } as const;
    const page = html({ ...draft, canRun: false, drawnBy }, null);
    expect(page).toContain("Run is off while Claude Code draws.");
    expect(page).not.toContain("cannot run yet");
  });

  it("offers a normal chat none of what belongs to a run", () => {
    const chat: PlainChat = {
      chatId: "chat-1",
      projectId: "shop",
      title: "Fix the footer",
      agent: "unknown",
      state: "done",
      createdAt: "2026-12-24T10:00:00.000Z",
      turn: { startedAt: "2026-12-24T10:00:00.000Z", endedAt: "2026-12-24T10:00:38.000Z" },
      files: 2,
      answered: true,
      inProject: true,
      ownFolder: false,
      begun: null,
      lastWorkId: null,
      ranAt: null,
      askedAt: null,
    };
    const page = html(plainChatWork(chat), "chat", chat);
    expect(page).not.toContain("Receipt");
    expect(page).not.toContain("All steps");
    expect(page).not.toContain("Run is off");
  });
});
