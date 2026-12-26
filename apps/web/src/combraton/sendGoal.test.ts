import { describe, expect, it } from "@effect/vitest";

import { leftAsItIs, type MessageBox, sendGoal } from "./sendGoal";

// A message box and a server that answers when the test says so.
function pressSend(first: Partial<{ text: string; onlyText: boolean }> = {}) {
  const now = { text: " Retry failed messages ", onlyText: true, onScreen: true, ...first };
  const started: unknown[] = [];
  const drawn: unknown[] = [];
  let answer: (workId: string | null) => void = () => undefined;
  const box: MessageBox = {
    readText: () => now.text,
    holdsOnlyText: () => now.onlyText,
    isOnScreen: () => now.onScreen,
    write: (text) => {
      now.text = text;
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
    (work) => started.push(work),
  );
  const answered = async (workId: string | null) => {
    answer(workId);
    await sent;
  };
  return { now, started, drawn, answered };
}

describe("Send with Workflow chosen", () => {
  it("empties the box and opens the new work", async () => {
    const { now, started, drawn, answered } = pressSend();
    await answered("work-1");
    expect(drawn).toEqual([{ goal: "Retry failed messages", onlyText: true }]);
    expect(now.text).toBe("");
    expect(started).toEqual([{ workId: "work-1", open: true }]);
  });

  it("keeps only what was typed after the goal, and says that the work has started", async () => {
    const { now, started, answered } = pressSend({ text: "Retry failed messages" });
    now.text = "Retry failed messages but not at night";
    await answered("work-1");
    expect(now.text).toBe("but not at night");
    expect(started).toEqual([{ workId: "work-1", open: false }]);
  });

  it("leaves a goal alone that was changed itself", async () => {
    const { now, started, answered } = pressSend({ text: "Retry failed messages" });
    now.text = "Retry all failed messages";
    await answered("work-1");
    expect(now.text).toBe("Retry all failed messages");
    expect(started).toEqual([{ workId: "work-1", open: false }]);
  });

  it("does not leave the page for a file that was added meanwhile", async () => {
    const { now, started, answered } = pressSend();
    now.onlyText = false;
    await answered("work-1");
    expect(now.text).toBe("");
    expect(started).toEqual([{ workId: "work-1", open: false }]);
  });

  it("does not pull the person out of another chat", async () => {
    const { now, started, answered } = pressSend();
    now.onScreen = false;
    await answered("work-1");
    expect(now.text).toBe("");
    expect(started).toEqual([{ workId: "work-1", open: false }]);
  });

  it("keeps everything when it failed, and says that the draft holds more than text", async () => {
    const { now, started, drawn, answered } = pressSend({ onlyText: false });
    await answered(null);
    expect(drawn).toEqual([{ goal: "Retry failed messages", onlyText: false }]);
    expect(now.text).toBe(" Retry failed messages ");
    expect(started).toEqual([]);
  });
});

describe("a template chosen above the box", () => {
  it("sends no goal, and leaves what stands in the box", async () => {
    const written: string[] = [];
    const goals: string[] = [];
    const started: unknown[] = [];
    const box: MessageBox = {
      readText: () => "Half a thought",
      holdsOnlyText: () => false,
      isOnScreen: () => true,
      write: (text) => void written.push(text),
    };
    await sendGoal(
      leftAsItIs(box),
      async ({ goal }) => {
        goals.push(goal);
        return "work-1";
      },
      (work) => started.push(work),
    );
    expect(goals).toEqual([""]);
    expect(written).toEqual([]);
    expect(started).toEqual([{ workId: "work-1", open: true }]);
  });
});
