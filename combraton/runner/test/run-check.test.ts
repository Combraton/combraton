import * as NodeURL from "node:url";

import * as HostProcess from "@combraton-base/shared/HostProcess";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import { NOT_ONE_LINE, notKnown } from "../src/one-line.ts";
import { type CommandEnd, runCommand as run } from "../src/run-check.ts";
import { commandEnvironment as environment, onWindows } from "../src/testing/index.ts";

const runCommand = (command: string, folder: string) => run(command, folder, environment);

const inFolder = <A, E>(test: (folder: string) => Effect.Effect<A, E, NodeServices.NodeServices>) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    return yield* test(yield* fs.makeTempDirectoryScoped({ prefix: "a check é " }));
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer));

it.live("runs with the shell in the folder and keeps both kinds of output", () =>
  inFolder(
    Effect.fnUntraced(function* (folder) {
      const command = `sh -c "echo é > here.txt; cat here.txt; echo wrong >&2; exit 3"`;
      const end = yield* runCommand(command, folder);
      expect(end.exitCode).toBe(3);
      expect(end.output.split("\n").toSorted()).toEqual(["", "wrong", "é"]);
    }),
  ),
);

it.live("keeps the end of a long output", () =>
  inFolder(
    Effect.fnUntraced(function* (folder) {
      const { output } = yield* runCommand(`sh -c "seq 1 20000; echo the end"`, folder);
      expect(output).toHaveLength(20_000);
      expect(output.endsWith("20000\nthe end\n")).toBe(true);
    }),
  ),
);

it.live("gives no input, so a command that asks something does not hang", () =>
  inFolder(
    Effect.fnUntraced(function* (folder) {
      expect((yield* runCommand(`sh -c "read answer"`, folder)).exitCode).not.toBe(0);
    }),
  ),
);

it.live("has no exit code when it could not start", () =>
  inFolder(
    Effect.fnUntraced(function* (folder) {
      const { exitCode, output } = yield* runCommand("true", `${folder}/not there`);
      expect(exitCode).toBeNull();
      expect(output).toMatch(/could not run/);
    }),
  ),
);

/** A command that starts another program, writes down its number, and ends or waits for it. */
const startsAnother = (then: "ends" | "waits") => {
  // On Windows Node ends its own children with itself, unless they are detached. Few programs do that.
  // It works one folder higher, because Windows removes no folder that a program works in.
  const start = `const other = require('child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'inherit', detached: ${onWindows}, cwd: '..' });`;
  const note = "require('fs').writeFileSync('pid.txt', String(other.pid));";
  const end = then === "ends" ? "console.log('é'); process.exit();" : "";
  return `"${process.execPath}" -e "${start} ${note} ${end}"`;
};

/** Whether the program that `startsAnother` started was still there. `SIGKILL` also ends it. */
const signal = Effect.fnUntraced(function* (folder: string, how: 0 | "SIGKILL") {
  const fs = yield* FileSystem.FileSystem;
  const pid = Number(yield* fs.readFileString(`${folder}/pid.txt`));
  return yield* Effect.try({ try: () => process.kill(pid, how), catch: String }).pipe(
    Effect.orElseSucceed(() => false),
  );
});

/** Waits until that program is gone. The test runs out of time when it stays. */
const isGone = (folder: string) =>
  signal(folder, 0).pipe(Effect.repeat({ while: (isThere) => isThere }));

it.live("stops everything the command started when it is interrupted", () =>
  inFolder(
    Effect.fnUntraced(function* (folder) {
      const running = yield* Effect.forkChild(runCommand(startsAnother("waits"), folder));
      const passes = ({ exitCode }: CommandEnd) => exitCode === 0;
      yield* runCommand("test -s pid.txt", folder).pipe(Effect.repeat({ until: passes }));
      yield* Fiber.interrupt(running);
      yield* isGone(folder);
    }),
  ),
);

it.live("passes with the sign for not only when the command fails, as in Fix a bug", () =>
  inFolder(
    Effect.fnUntraced(function* (folder) {
      const fs = yield* FileSystem.FileSystem;
      // As `gradlew.bat` tells of a failure.
      yield* fs.writeFileString(`${folder}/fails.cmd`, "@exit /b 1\r\n");
      const batch = onWindows ? "fails.cmd" : "false";
      const ends = (code: number) => `"${process.execPath}" -e "process.exit(${code})"`;
      const codeOf = (command: string) =>
        Effect.map(runCommand(`! (${command}\n)`, folder), ({ exitCode }) => exitCode);
      for (const red of [ends(3), `${ends(0)} && ${ends(3)}`, "exit 3", batch, "no-such-program"]) {
        expect(yield* codeOf(red), red).toBe(0);
      }
      for (const green of [ends(0), `${ends(0)} && ${ends(0)}`, `${ends(3)} || ${ends(0)}`]) {
        expect(yield* codeOf(green), green).toBe(1);
      }
      const { output } = yield* runCommand("! (echo red&& exit 3\n)", folder);
      expect(output.trim()).toBe("red");
    }),
  ),
);

/** A command that writes a file and ends with this code. */
const writes = (file: string, code = 0) =>
  `"${process.execPath}" -e "require('fs').writeFileSync('${file}', ''); process.exit(${code})"`;
const batch = onWindows ? "batch.cmd" : "true";

it.live.each([
  ["the first fails", [writes("a", 3), writes("b")], 0, "a b"],
  ["the last fails", [writes("a"), writes("b", 3)], 3, "a b"],
  ["three", [writes("a"), writes("b", 3), "", "# The last counts.", writes("c")], 0, "a b c"],
  ["one goes on and fails", [`${writes("a")} &&`, writes("b", 3)], 3, "a b"],
  ["one goes on and stops", [`${writes("a", 3)} &&`, writes("b")], 3, "a"],
  ["a batch file is first", [batch, writes("b")], 0, "b"],
  ["turned, the last fails", ["! (" + writes("a"), writes("b", 3), ")"], 0, "a b"],
  ["turned, the first fails", ["! (" + writes("a", 3), writes("b"), ")"], 1, "a b"],
] as const)("runs each line of a command, and the last one counts: %s", ([, lines, code, files]) =>
  inFolder(
    Effect.fnUntraced(function* (folder) {
      const fs = yield* FileSystem.FileSystem;
      yield* fs.writeFileString(`${folder}/batch.cmd`, "@exit /b 0\r\n");
      expect(yield* runCommand(lines.join("\n"), folder)).toEqual({ exitCode: code, output: "" });
      const there = yield* fs.readDirectory(folder);
      expect(
        there
          .filter((name) => name !== "batch.cmd")
          .toSorted()
          .join(" "),
      ).toBe(files);
    }),
  ),
);

it.live("runs a block over several lines, and on Windows says that it cannot", () =>
  inFolder(
    Effect.fnUntraced(function* (folder) {
      const fs = yield* FileSystem.FileSystem;
      const end = yield* runCommand(`if true\nthen ${writes("a")}\nfi`, folder);
      expect(end).toEqual(
        onWindows ? { exitCode: null, output: NOT_ONE_LINE } : { exitCode: 0, output: "" },
      );
      expect(yield* fs.exists(`${folder}/a`)).toBe(!onWindows);
    }),
  ),
);

describe.runIf(onWindows)("signs that only sh knows", () => {
  /** What `cmd.exe` makes of it by itself: the second command is only words, and the first is happy. */
  const alone = Effect.fnUntraced(function* (command: string, folder: string) {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    return yield* spawner.exitCode(ChildProcess.make(command, [], { cwd: folder, shell: true }));
  });

  it.live.each([
    [`echo start; ${writes("a", 3)}`, ";", 0],
    [`mkdir out; ${batch}`, ";", 0],
    [`${writes("b", 3)}\nexit $?`, "$?", null],
    [`${writes("b", 3)}\nexit $code`, "$code", null],
    [`${writes("b")} # all`, "#", null],
    [`cd $DIR\n${writes("b")}`, "$DIR", null],
    [`cd \`pwd\` && ${writes("b")}`, "`", null],
  ] as const)("never runs on Windows what only sh knows: %s", ([command, sign, before]) =>
    inFolder(
      Effect.fnUntraced(function* (folder) {
        const fs = yield* FileSystem.FileSystem;
        const refused = { exitCode: null, output: notKnown(sign) };
        expect(yield* runCommand(command, folder)).toEqual(refused);
        // A refusal is not turned round, so "Fix a bug" does not take it for a test that fails.
        expect(yield* runCommand(`! (${command}\n)`, folder)).toEqual(refused);
        expect(yield* fs.readDirectory(folder)).toEqual([]);
        if (before === null) return;
        expect(yield* alone(command, folder)).toBe(before);
        expect(yield* fs.exists(`${folder}/a`)).toBe(false);
      }),
    ),
  );

  it.live.each([
    ['powershell -NoProfile -c "$x = 3; exit $x"', 3, ""],
    [`"${process.execPath}" -p "process.argv[1]" /t:Clean;Build me#2 c$`, 0, "/t:Clean;Build\n"],
  ] as const)("still runs on Windows what cmd.exe knows: %s", ([command, exitCode, output]) =>
    inFolder(
      Effect.fnUntraced(function* (folder) {
        expect(yield* runCommand(command, folder)).toEqual({ exitCode, output });
      }),
    ),
  );
});

it.live("ends with its command, and stops what the command left running", () =>
  inFolder(
    Effect.fnUntraced(function* (folder) {
      // As `npm start &` does, the other program keeps the output open.
      const [duration, end] = yield* Effect.timed(runCommand(startsAnother("ends"), folder));
      expect(end).toEqual({ exitCode: 0, output: "é\n" });
      expect(Duration.toSeconds(duration)).toBeLessThan(20);
      // Windows cannot find it by the command that is over, so there it goes on until the test ends it.
      if (onWindows) expect(yield* signal(folder, "SIGKILL")).toBe(true);
      yield* isGone(folder);
    }),
  ),
);

// On Windows nothing waits beside the command, as the README says.
it.live.skipIf(onWindows)("stops soon after a hard kill of the app", () =>
  inFolder(
    Effect.fnUntraced(function* (folder) {
      // It does not listen to a polite stop, and its shell has a child.
      const command = 'trap "" TERM; sleep 30 & echo $! > pid.txt; wait';
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const app = yield* spawner.spawn(
        ChildProcess.make(yield* HostProcess.ExecutablePath, [
          NodeURL.fileURLToPath(new URL("app-with-command.ts", import.meta.url)),
          command,
          folder,
        ]),
      );
      const passes = ({ exitCode }: CommandEnd) => exitCode === 0;
      yield* runCommand("test -s pid.txt", folder).pipe(Effect.repeat({ until: passes }));
      yield* app.kill({ killSignal: "SIGKILL" });
      const isGone = yield* runCommand('! kill -0 "$(cat pid.txt)"', folder).pipe(
        Effect.repeat({ until: passes }),
        Effect.timeoutOption("3 seconds"),
      );
      expect(Option.isSome(isGone)).toBe(true);
    }, Effect.scoped),
  ),
);

it.live.skipIf(onWindows)("does not show the command what watches the app", () =>
  inFolder(
    Effect.fnUntraced(function* (folder) {
      const command =
        "if { true >&3; } 2>/dev/null || { true <&3; } 2>/dev/null; then echo open; fi";
      expect(yield* runCommand(command, folder)).toEqual({ exitCode: 0, output: "" });
      // `wait` ends at once, because the shell has no child. Only that shell has the word in its name.
      const word = `ird-${process.pid}`;
      const look = `: b${word}; wait; ps -A -o command= > all.txt; grep -c '[b]${word}' all.txt`;
      expect((yield* runCommand(look, folder)).output.trim()).toBe("1");
    }),
  ),
);

// Windows has no signals: a command that was ended there has a number like any other.
it.live.skipIf(onWindows)("keeps the output of a command that a signal ended, and names it", () =>
  inFolder(
    Effect.fnUntraced(function* (folder) {
      const { exitCode, output } = yield* runCommand("echo important words; kill -9 $$", folder);
      expect(exitCode).toBeNull();
      expect(output).toBe("important words\nThe command was ended by the signal SIGKILL.");
    }),
  ),
);

it.live("gives the command only the environment that it is given", () =>
  inFolder(
    Effect.fnUntraced(function* (folder) {
      const more = { ...environment, BIRD: "owl é" };
      const command = `"${process.execPath}" -p "[process.env.BIRD, process.env.HOME].join()"`;
      const { output } = yield* run(command, folder, more);
      expect(output).toBe("owl é,\n");
    }),
  ),
);
