import { describe, expect, it } from "@effect/vitest";

import { type MessageBox, sendGoal } from "./sendGoal";

// A message box and a server that answers when the test says so.
function pressSend(first: Partial<{ text: string; onlyText: boolean }> = {}) {
  const now = { text: " Retry failed messages ", onlyText: true, onScreen: true, ...first };
  const opened: string[] = [];
  const drawn: unknown[] = [];
  let answer: (workId: string | null) => void = () => undefined;
  const box: MessageBox = {
    readText: () => now.text,
    holdsOnlyText: () => now.onlyText,
    isOnScreen: () => now.onScreen,
    clear: () => {
      now.text = "";
    },
  };
  const sent = sendGoal(
    box,
    (goal) => {
      drawn.push(goal);
      return new Promise((resolve) => {
        answer = resolve;
      });
    },
    (workId) => opened.push(workId),
  );
  const answered = async (workId: string | null) => {
    answer(workId);
    await sent;
  };
  return { now, opened, drawn, answered };
}

describe("Send with Workflow chosen", () => {
  it("empties the box and opens the new work", async () => {
    const { now, opened, drawn, answered } = pressSend();
    await answered("work-1");
    expect(drawn).toEqual([{ goal: "Retry failed messages", onlyText: true }]);
    expect(now.text).toBe("");
    expect(opened).toEqual(["work-1"]);
  });

  it("keeps what was typed while the goal was being sent", async () => {
    const { now, opened, answered } = pressSend();
    now.text = "Retry failed messages, but not at night";
    await answered("work-1");
    expect(now.text).toBe("Retry failed messages, but not at night");
    expect(opened).toEqual([]);
  });

  it("empties the box but opens nothing when the person has gone to another chat", async () => {
    const { now, opened, answered } = pressSend();
    now.onScreen = false;
    await answered("work-1");
    expect(now.text).toBe("");
    expect(opened).toEqual([]);
  });

  it("keeps a changed text also when the person has gone to another chat", async () => {
    const { now, opened, answered } = pressSend();
    now.text = "Retry failed messages, but not at night";
    now.onScreen = false;
    await answered("work-1");
    expect(now.text).toBe("Retry failed messages, but not at night");
    expect(opened).toEqual([]);
  });

  it("keeps a file that was added while the goal was being sent", async () => {
    const { now, opened, answered } = pressSend();
    now.onlyText = false;
    await answered("work-1");
    expect(now.text).not.toBe("");
    expect(opened).toEqual([]);
  });

  it("keeps everything when it failed, and says that the draft holds more than text", async () => {
    const { now, drawn, answered } = pressSend({ onlyText: false });
    await answered(null);
    expect(drawn).toEqual([{ goal: "Retry failed messages", onlyText: false }]);
    expect(now.text).toBe(" Retry failed messages ");
  });
});
