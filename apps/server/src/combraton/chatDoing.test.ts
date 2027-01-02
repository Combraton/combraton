// What an agent does at this moment, in the words of the log.
import type { OrchestrationV2TurnItem } from "@combraton-base/contracts";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { doingOf } from "./chatDoing.ts";
import { doingWords, withoutOwnFolder } from "./doingWords.ts";

type Item = OrchestrationV2TurnItem;

/** An item with only what the words are made from. */
const item = (id: string, what: object): Item =>
  ({ id, status: "running", title: null, ...what }) as unknown as Item;
const tool = (toolName: string, input: object, id = toolName) =>
  item(id, { type: "dynamic_tool", toolName, input });
const command = (input: string, id = input) => item(id, { type: "command_execution", input });
const edit = (fileName: string, more: object = {}, id = fileName) =>
  item(id, { type: "file_change", fileName, operation: "edit", ...more });
const done = (one: Item): Item => ({ ...one, status: "completed" });
const refused = (one: Item): Item =>
  ({ ...one, status: "failed", toolNonExecutionKind: "user-rejected" }) as Item;

describe("the words of one action", () => {
  it.each([
    [command("npm test"), "Running npm test"],
    [command("/bin/zsh -lc 'npm test'"), "Running npm test"],
    [command("npm test\n&& npm run lint"), "Running npm test && npm run lint"],
    [command("echo \u202Eabc"), "Running echo <U+202E>abc"],
    [edit("/runs/run-1/src/messages.tsx"), "Editing messages.tsx"],
    [edit("src/new.ts", { operation: "create" }), "Creating new.ts"],
    [edit("src/new.ts", { operation: undefined }), "Writing new.ts"],
    [edit("C:\\work\\old.ts", { operation: "delete" }), "Deleting old.ts"],
    [
      edit("a.ts", { changes: ["a.ts", "b.ts"].map((path) => ({ operation: "update", path })) }),
      "Editing 2 files",
    ],
    [tool("Read", { file_path: "/runs/run-1/send.ts" }), "Reading send.ts"],
    [tool("Grep", { pattern: "retry", path: "src/notify" }), "Searching retry in notify"],
    [item("s", { type: "file_search", pattern: "retry" }), "Searching retry"],
    [item("w", { type: "web_search", patterns: ["effect retry"] }), "Searching the web"],
    [item("f", { type: "web_search", patterns: ["https://a.dev/b"] }), "Reading a web page"],
  ])("are those of the log, in the form of now: %#", (one, words) => {
    expect(doingWords(one)).toBe(words);
  });

  it.each([
    ["cd /runs/one && npm test", "npm test"],
    ['cd "/runs/one" && npm test && npm run lint', "npm test && npm run lint"],
    ["/bin/zsh -lc 'cd /runs/one/ && npm test'", "npm test"],
    ["cd /runs/two && npm test", "cd /runs/two && npm test"],
    ["cd /runs/one/web && npm test", "cd /runs/one/web && npm test"],
    ["cd /runs/one; npm test", "cd /runs/one; npm test"],
    ["cd /runs/one", "cd /runs/one"],
  ])("leave out the way into the agent's own folder, and into no other one: %s", (input, words) => {
    expect(doingWords(withoutOwnFolder(command(input), "/runs/one"))).toBe(`Running ${words}`);
  });

  it.each(["cd '/my runs/1' && npm test", "cd /my\\ runs/1 && npm test"])(
    "know the own folder also by a name with a space: %s",
    (input) => {
      expect(doingWords(withoutOwnFolder(command(input), "/my runs/1"))).toBe("Running npm test");
      expect(doingWords(withoutOwnFolder(command(input), null))).toBe(`Running ${input}`);
    },
  );

  it.each([
    ['cd "C:\\work\\run 1" && npm test', "npm test"],
    ["cd 'C:\\work\\run 1' && npm test", "npm test"],
    ['cd "C:\\work\\run 2" && npm test', 'cd "C:\\work\\run 2" && npm test'],
    // A shell reads these as another folder than the one that is written there.
    ['cd "C:\\work\\run 1\\" && npm test', 'cd "C:\\work\\run 1\\" && npm test'],
    ['cd "C:\\\\work\\run 1" && npm test', 'cd "C:\\\\work\\run 1" && npm test'],
  ])("know the own folder on Windows: %s", (input, words) => {
    expect(doingWords(withoutOwnFolder(command(input), "C:\\work\\run 1"))).toBe(
      `Running ${words}`,
    );
  });

  it("are the command itself, also when the agent gives it a name", () => {
    const named = item("c", {
      type: "command_execution",
      input: "npm test && npm publish",
      description: "Run the tests",
    });
    expect(doingWords(named)).toBe("Running npm test && npm publish");
  });

  it("are missing where there are none", () => {
    expect(doingWords(tool("mcp__combraton__combraton_submit_output", {}))).toBeNull();
    expect(doingWords(tool("combraton.combraton_submit_output", {}))).toBeNull();
    expect(doingWords(tool("Task", { prompt: "Look" }))).toBeNull();
    // Before the agent has said which file it is.
    expect(doingWords(edit("Edit result"))).toBeNull();
    expect(doingWords(tool("Read", {}))).toBeNull();
  });

  it("are never longer than a card and a line of the log can use", () => {
    const words = doingWords(command(`echo ${"a".repeat(5000)}`));
    expect(words?.length).toBeLessThanOrEqual(300);
    expect(words?.endsWith("…")).toBe(true);
  });

  it("show no key, also not the half of one that stands where they are cut", () => {
    const key = ["sk", "ant", "Zq7Vn2Kdabcdefghijklmnopqrstuvwx"].join("-");
    expect(doingWords(command(`deploy ${key}`))).toBe("Running deploy [hidden]");
    const words = doingWords(command(`${"a ".repeat(140)}${key}`));
    expect(words).toContain("[hidden]");
  });
});

/** Lets everything that can go on now go on. */
const settled = Effect.yieldNow.pipe(
  Effect.repeat({ times: 100 }),
  Effect.andThen(TestClock.adjust(1)),
);

/** Hands items to a chat one after the other, and gives all that was said until then. */
const chat = Effect.gen(function* () {
  const items = yield* Queue.unbounded<Item>();
  const said: (string | null)[] = [];
  yield* doingOf(Stream.fromQueue(items)).pipe(
    Stream.runForEach((words) => Effect.sync(() => said.push(words))),
    Effect.forkScoped,
  );
  const does = Effect.fnUntraced(function* (...more: readonly Item[]) {
    yield* Queue.offerAll(items, more);
    yield* settled;
    return said.at(-1);
  });
  return { does, said };
});

describe("what a chat does now", () => {
  it.effect("is its newest action, also for a moment after that has ended", () =>
    Effect.gen(function* () {
      const { does, said } = yield* chat;
      expect(yield* does(edit("a.ts"))).toBe("Editing a.ts");
      expect(yield* does(done(edit("a.ts")))).toBe("Editing a.ts");
      yield* TestClock.adjust("6 seconds");
      // Nothing is claimed that is long over.
      expect(said.at(-1)).toBeNull();
      expect(yield* does(command("npm test"))).toBe("Running npm test");
      yield* TestClock.adjust("10 minutes");
      expect(said.at(-1)).toBe("Running npm test");
    }).pipe(Effect.scoped),
  );

  it.effect("counts the files that it reads at once", () =>
    Effect.gen(function* () {
      const { does } = yield* chat;
      const read = (name: string) => tool("Read", { file_path: `src/${name}` }, name);
      expect(yield* does(read("a.ts"))).toBe("Reading a.ts");
      expect(yield* does(read("b.ts"), read("c.ts"))).toBe("Reading 3 files");
      const all = [read("a.ts"), read("b.ts"), read("c.ts")].map(done);
      expect(yield* does(...all)).toBe("Reading 3 files");
    }).pipe(Effect.scoped),
  );

  it.effect("goes back to a command that still runs, and does not listen to what is said", () =>
    Effect.gen(function* () {
      const { does, said } = yield* chat;
      yield* does(command("npm run dev"));
      expect(yield* does(done(edit("a.ts")))).toBe("Editing a.ts");
      const says = item("m", { type: "assistant_message", text: "I look", streaming: true });
      expect(yield* does(says)).toBe("Editing a.ts");
      yield* TestClock.adjust("6 seconds");
      expect(said.at(-1)).toBe("Running npm run dev");
      expect(yield* does(tool("Task", {}))).toBeNull();
    }).pipe(Effect.scoped),
  );

  it.effect("is never an action that the person refused, nor again the one before it", () =>
    Effect.gen(function* () {
      const { does, said } = yield* chat;
      yield* does(edit("a.ts"), done(edit("a.ts")));
      expect(yield* does(command("rm -rf dist"))).toBe("Running rm -rf dist");
      expect(yield* does(refused(command("rm -rf dist")))).toBeNull();
      yield* TestClock.adjust("6 seconds");
      expect(said.at(-1)).toBeNull();
      const read = (name: string) => tool("Read", { file_path: name }, name);
      expect(yield* does(read("b.ts"), read("/etc/hosts"), read("c.ts"))).toBe("Reading 3 files");
      expect(yield* does(refused(read("/etc/hosts")))).toBeNull();
    }).pipe(Effect.scoped),
  );

  it.effect("is not told longer because another action goes on, or ends", () =>
    Effect.gen(function* () {
      const { does, said } = yield* chat;
      const helper = tool("Task", {});
      const server = command("npm run dev");
      yield* does(helper, server, edit("a.ts"), done(edit("a.ts")));
      for (let at = 0; at < 2; at += 1) {
        yield* TestClock.adjust("2 seconds");
        expect(yield* does(helper, server)).toBe("Editing a.ts");
      }
      yield* TestClock.adjust("2 seconds");
      yield* settled;
      expect(said.at(-1)).toBe("Running npm run dev");
      expect(yield* does(done(server))).toBeNull();
    }).pipe(Effect.scoped),
  );

  it.effect("is never again an action that has ended, whatever is still said of it", () =>
    Effect.gen(function* () {
      const { does, said } = yield* chat;
      const test = command("npm test");
      yield* does(test, done(test), command("npm run build"));
      expect(yield* does(done(test))).toBe("Running npm run build");
      expect(yield* does(test, done(command("npm run build")))).toBe("Running npm run build");
      yield* TestClock.adjust("6 seconds");
      expect(said.at(-1)).toBeNull();
    }).pipe(Effect.scoped),
  );
});

it.effect("follows 50 actions in a second without falling behind", () =>
  Effect.gen(function* () {
    const items = Array.from({ length: 50 }, (_, at) => command(`echo ${at}`));
    const all = items.flatMap((one) => [one, done(one)]);
    const fiber = yield* doingOf(Stream.fromIterable(all)).pipe(
      Stream.runCollect,
      Effect.forkChild,
    );
    yield* settled;
    yield* TestClock.adjust("6 seconds");
    const said = [...(yield* Fiber.join(fiber))];
    expect(said.slice(-2)).toEqual(["Running echo 49", null]);
  }),
);
