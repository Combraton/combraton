import { describe, expect, it } from "vite-plus/test";

import { follower } from "./follower.ts";

/** An answer goes through a few promises before it is there. */
async function settled() {
  for (let times = 0; times < 5; times += 1) await Promise.resolve();
}

/** A question whose answers the test gives, one after the other. */
function asked() {
  const open: { answer: (value: string) => void; fail: (error: Error) => void }[] = [];
  const of = follower(
    () => new Promise<string>((answer, fail) => void open.push({ answer, fail })),
  );
  return { open, of };
}

describe("a question that is followed", () => {
  it("is asked once for the same news, and again for other news", async () => {
    const { open, of } = asked();
    of.want("1");
    of.want("1");
    open[0]?.answer("one");
    await settled();
    expect(of.now()).toMatchObject({ value: "one", isAsking: false });
    of.want("1");
    expect(open).toHaveLength(1);
    of.want("2");
    expect(of.now()).toMatchObject({ value: "one", isAsking: true });
    expect(open).toHaveLength(2);
  });

  it("waits for its answer, and then asks once for all that came meanwhile", async () => {
    const { open, of } = asked();
    for (const news of ["1", "2", "3"]) of.want(news);
    expect(open).toHaveLength(1);
    open[0]?.answer("one");
    await settled();
    expect(open).toHaveLength(2);
    // The first answer is shown meanwhile, though it is not the newest.
    expect(of.now().value).toBe("one");
    open[1]?.answer("three");
    await settled();
    expect(open).toHaveLength(2);
    expect(of.now().value).toBe("three");
  });

  it("keeps the last answer beside a problem, until it is asked again", async () => {
    const { open, of } = asked();
    of.want("1");
    open[0]?.answer("one");
    await settled();
    of.want("2");
    open[1]?.fail(new Error("no"));
    await settled();
    expect(of.now()).toMatchObject({ value: "one", isAsking: false });
    expect(of.now().problem).not.toBeNull();
    of.again();
    open[2]?.answer("two");
    await settled();
    expect(of.now()).toMatchObject({ value: "two", problem: null });
  });
});
