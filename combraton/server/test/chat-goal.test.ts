// A work that is a drawing of a normal chat: the goal is what the person asked there.
import type { StartFrom } from "@combraton/drawing/views";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { goalOfMessages } from "../src/chat-goal.ts";
import type { SaidInChat } from "../src/index.ts";
import { workflow } from "./examples.ts";
import { makeTestPlace, projectId, watchUntil } from "./testkit.ts";

const chatId = "a normal chat";
const ofChat: StartFrom = { kind: "workflow", workflow };
const template: StartFrom = { kind: "template", templateId: "build-then-review", values: {} };
const at = (minute: number) => `2026-12-25T10:0${minute}:00.000Z`;

const goalAfter = (
  said: readonly SaidInChat[],
  { goal = "", from = ofChat }: { readonly goal?: string; readonly from?: StartFrom } = {},
) =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    place.agents.personSaid.set(chatId, said);
    return yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { workId } = yield* server.createWork({ projectId, goal, from, chatId });
        const work = yield* watchUntil(server, workId, () => true);
        return work.goal;
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer));

describe("the goal of a work that is a drawing of a chat", () => {
  it.live("is all that the person wrote there, in its order", () =>
    Effect.gen(function* () {
      const said = [
        { at: at(3), text: "Also show the hour." },
        { at: at(1), text: "Show when each message was last tried." },
        // Nobody can tell what this one was.
        { at: at(2), text: null },
      ];
      expect(yield* goalAfter(said)).toBe(
        "Show when each message was last tried.\n\nAlso show the hour.",
      );
    }),
  );

  it.live("is the name of the drawing when nothing in the chat can be read", () =>
    Effect.gen(function* () {
      expect(yield* goalAfter([])).toBe(workflow.name);
    }),
  );

  it.live("is what the person typed when they typed one, and a template asks for its own", () =>
    Effect.gen(function* () {
      const said = [{ at: at(1), text: "From the chat." }];
      expect(yield* goalAfter(said, { goal: " Mend it " })).toBe("Mend it");
      expect(yield* goalAfter(said, { from: template })).not.toContain("From the chat.");
    }),
  );
});

describe("a goal from the messages of a chat", () => {
  const messages = (...texts: readonly string[]) =>
    texts.map((text, minute) => ({ at: at(minute), text }));

  it("names the files that hung on a message, also on one without words", () => {
    const said: readonly SaidInChat[] = [
      { at: at(1), text: "Make it look like this.", files: ["the page.png", "two\nlines.txt"] },
      { at: at(2), text: null, files: ["more.png"] },
    ];
    expect(goalOfMessages(said)).toBe(
      `Make it look like this.
[Attached in the chat, and not here: "the page.png", "two lines.txt"]

[Attached in the chat, and not here: "more.png"]`,
    );
  });

  it("has no keys, also not half of one where a long message is cut", () => {
    // Put together here, so that no file of ours holds anything that looks like a real key.
    const key = ["sk", "ant", "api03", "Zq7Vn2Kd".repeat(4)].join("-");
    const said = messages(`Use ${key} here.`, "PASSWORD=Zq7Vn2Kd", "Paint it red.");
    expect(goalOfMessages(said)).toBe("Use [hidden] here.\n\nPASSWORD=[hidden]\n\nPaint it red.");
    for (const before of [19_770, 19_790, 19_800, 19_830]) {
      const long = `${"a ".repeat(before / 2)}${key}${" b".repeat(5000)}`;
      expect(goalOfMessages(messages(long))).not.toMatch(/sk-ant|Zq7V/);
    }
  });

  it("leaves everything else as the person wrote it", () => {
    const mail = ["support", "shop.example"].join("@");
    const said = `Put ${mail} into the footer. It breaks at /orders?status=open&page=2.`;
    expect(goalOfMessages(messages(said))).toBe(said);
  });

  it("keeps the first message of a long chat and the last ones that fit, and says so", () => {
    const [second, third, fourth] = ["b", "c", "d"].map((letter) => letter.repeat(9000));
    const goal = goalOfMessages(
      messages("The first.", `${second}`, "Short.", `${third}`, `${fourth}`),
    );
    expect(goal).toBe(
      ["The first.", "[1 message in between is left out here, because the chat is long.]"]
        .concat(["Short.", `${third}`, `${fourth}`])
        .join("\n\n"),
    );
  });

  it("never becomes longer than a goal may be, and says where a message is cut", () => {
    for (const texts of [["a".repeat(50_000)], ["a".repeat(50_000), "b", "c".repeat(50_000)]]) {
      const goal = goalOfMessages(messages(...texts));
      expect(goal.length).toBeLessThanOrEqual(20_000);
      expect(goal.length).toBeGreaterThan(19_000);
      expect(goal).toContain("[The rest of this message is left out here, because it is long.]");
    }
  });
});
