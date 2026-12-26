// Finds commands that publish, deploy, send or delete something outside the project folder. It reads
// the command as text, so it cannot see what a script does inside. When it cannot tell, it says yes.
import { programs } from "./risky-programs.ts";
import {
  baseName,
  COMMAND_IN_QUOTES,
  depthAfter,
  END_OF_BACKTICKS,
  has,
  splitCommands,
  withoutFlags,
  type Words,
} from "./shell-text.ts";

const wholeFolder = /^(\.\/)*(\*|\.\*|\.git|\.)?\/*$/;
const deletesOutside = (paths: Words, depth: number) =>
  paths.some((path) => {
    const end = depthAfter(path, depth);
    return end <= 0 || (depth === 0 && wholeFolder.test(path));
  });

// A word such as "deploy", "publish:docs" or "site-deploy.sh", but not "deploy.test.ts".
const releaseWord = /(^|[:._-])(un)?(publish|deploy)([:._-]|$)|^publishTo[A-Z]/i;
const releaseScript = /^release([:._-]|$)/i;
const onlyLooks = /(^|[:._-])(tests?|spec|check|lint|verify|validate|dry|notes)([:._-]|$)/i;
const isReleaseWord = (word: string) => releaseWord.test(word) && !onlyLooks.test(word);
const isReleaseScript = (word: string) =>
  isReleaseWord(word) || (releaseScript.test(word) && !onlyLooks.test(word));

const lookers =
  "echo printf cat grep rg ls cd test [ head tail wc diff true false sleep mkdir cp mv touch which type vitest jest pytest mocha playwright tsc eslint prettier ruff mypy";
const harmless = new Set(lookers.split(" "));
const alwaysRisky = new Set(
  "semantic-release release-it np gh-pages surge dropdb fastlane".split(" "),
);
const deleters = new Set("rm rmdir unlink shred rimraf trash del rd".split(" "));
const packageManagers = new Set("npm pnpm yarn bun".split(" "));
const shells = new Set("bash sh zsh dash ash ksh fish . source".split(" "));
const scriptRunners = new Set([
  ...shells,
  ..."node python python3 deno tsx ts-node ruby php perl make just task rake".split(" "),
]);
const before = new Set(
  "then do else if while until ! { time timeout nice sudo env command exec eval nohup npx bunx pnpx xvfb-run builtin caffeinate doas ionice setsid stdbuf watch".split(
    " ",
  ),
);
const inContainer = new Set("docker podman".split(" "));
const databases = new Set("psql mysql mariadb sqlite3 sqlcmd".split(" "));

const takesValue = new Set("--filter -F --workspace -w --prefix --dir -C --cwd".split(" "));
/** Where a command runs: how deep below the project folder, and inside of how many other commands. */
interface Place {
  readonly depth: number;
  readonly nested: number;
}
const within = ({ depth, nested }: Place): Place => ({ depth, nested: nested + 1 });
// `sudo sh -c "xargs npm exec ..."`: nobody writes more commands into each other than this.
const MOST_NESTED = 5;

// `npm run deploy`, `pnpm publish`, but not `npm test deploy`: what follows a test are its files.
function packageManager(args: Words, place: Place): boolean {
  const end = args.indexOf("--");
  const own = (end < 0 ? args : args.slice(0, end)).filter(
    (word, index) => !word.startsWith("-") && !takesValue.has(args[index - 1] ?? ""),
  );
  if (runsTargets.has(own[0] ?? ""))
    return isRisky(args.slice(args.indexOf(own[0] ?? "")), within(place));
  const run = own.findIndex((word) => has(["exec", "dlx", "x"], word));
  if (run >= 0) return isRisky(args.slice(args.indexOf(own[run] ?? "") + 1), within(place));
  const test = own.findIndex((word) => word === "t" || onlyLooks.test(word));
  return (test < 0 ? own : own.slice(0, test)).some(isReleaseScript);
}

const deletesData = /\b(drop\s+(table|database|schema)|truncate\s+table|delete\s+from)\b/i;
const emptiesTable = /\btruncate\s/i;
const dryRun = /^--dry-?run(=(?!none$|false$).*)?$/i;

// The names of tests: `pytest -k deploy` runs the tests of deploying. `make test deploy` does both.
const tester = /^(pytest|vitest|jest|mocha|playwright|rspec|phpunit|unittest)$/;
const testWord = /^tests?$|(^|[._-])(tests?|spec)\.\w+$/;
function withoutTestNames(args: Words): Words {
  const test = args.findIndex((word, index) => {
    const name = baseName(word);
    // After a flag it may be a value: `--env test deploy`.
    return tester.test(name) || (testWord.test(name) && !args[index - 1]?.startsWith("-"));
  });
  return withoutFlags(test < 0 ? args : args.slice(0, test));
}

// These do one thing after the other: `make test deploy`, `nx run-many --targets=test,deploy`.
const runsTargets = new Set(
  "make just task rake gradle gradlew mvn mvnw turbo nx lerna gulp grunt ant sbt lein npm-run-all run-s run-p".split(
    " ",
  ),
);
const targetsIn = (args: Words) =>
  withoutFlags(
    args.map((word) => word.replace(/^--targets?=/, "")),
    ..."--tests --filter -F --projects --scope --exclude -pl -C -f".split(" "),
  ).flatMap((word) => word.split(/[\s,;+]+/));

// Where the real command starts: after `/usr/bin/sudo -u root`, `timeout 60`, `nice -n 10` or `FOO=1`.
function commandIn(all: Words): Words {
  const start = all.findIndex(
    (word, index) =>
      !(
        before.has(baseName(word)) ||
        /^\w+=/.test(word) ||
        (index > 0 && /^(-|\d+(\.\d+)?[smhd]?$)/.test(word)) ||
        (has(["-u", "-g", "-s", "-k"], all[index - 1] ?? "") && !word.includes("/"))
      ),
  );
  return start < 0 ? [] : all.slice(start);
}

// `xargs -n 1 git push` runs `git push`. What it deletes comes from elsewhere, so that is a risk.
function xargs(args: Words, place: Place): boolean {
  const start = args.findIndex(
    (word, index) => !word.startsWith("-") && !/^-[InPLsadE]$/.test(args[index - 1] ?? ""),
  );
  if (start < 0) return false;
  const command = args.slice(start);
  return command.some((word) => deleters.has(baseName(word))) || isRisky(command, within(place));
}

// `find . -exec git push \;` runs `git push`. What it deletes are the files that it finds.
function find(args: Words, place: Place): boolean {
  const own = args.slice(args.findIndex((word) => !/^-[LHPEXdsx]+$/.test(word)));
  const deletes = has(own, "-delete") || own.some((word) => deleters.has(baseName(word)));
  const flag = own.findIndex((word) => word.startsWith("-"));
  if (deletes && own.slice(0, flag).some((path) => depthAfter(path, place.depth) < 0)) return true;
  return own.some(
    (word, index) => /^-(exec|ok)(dir)?$/.test(word) && isRisky(upToEnd(own, index), within(place)),
  );
}
const upToEnd = (words: Words, start: number) => {
  const end = words.findIndex((word, index) => index > start && (word === ";" || word === "+"));
  return words.slice(start + 1, end < 0 ? undefined : end);
};

// The word after a flag may be its value, and then the script comes later: `bash -o pipefail x.sh`.
function scriptsIn(args: Words): Words {
  const isSure = (word: string, index: number) =>
    !word.startsWith("-") && !args[index - 1]?.startsWith("-");
  const sure = args.findIndex(isSure);
  return withoutFlags(sure < 0 ? args : args.slice(0, sure + 1));
}

// A shell gets its commands from elsewhere: `echo git push | sh`, `bash -s`, `bash <<< "git push"`.
function readsCommands(args: Words): boolean {
  const file = args.findIndex((word) => !word.startsWith("-"));
  const flags = file < 0 ? args : args.slice(0, file);
  if (has(flags, "--version", "--help")) return false;
  return file < 0 || has(flags, "-s") || args[file]?.startsWith("<") === true;
}

// A program that we do not know may start another one: `uv run python deploy.py`.
const MOST_STARTS = 20;
function startsRisky(words: Words, place: Place): boolean {
  const isProgram = (word: string) =>
    isKnownProgram(word) || (scriptRunners.has(word) && !has([".", "source"], word));
  // Not the first word, because that is the one we do not know, or `npx`.
  const starts = words.flatMap((word, index) =>
    index > 0 && isProgram(baseName(word)) ? [index] : [],
  );
  // Looking at each of very many takes long, and nobody writes that.
  if (starts.length > MOST_STARTS) return true;
  return starts.some((index) => isRisky(words.slice(index), within(place)));
}

// The shell text that a command runs in its turn, and how deep it runs: `bash -c "git push"`.
function innerText(program: string, args: Words, place: Place): readonly [string, Place] | null {
  if (program === "ssh") return [args.slice(1).join(" "), { ...place, depth: -1 }];
  const inline = args.findIndex((word) => /^-\w*c$/.test(word));
  if (shells.has(program) && inline >= 0) return [args[inline + 1] ?? "", place];
  return null;
}

// Whether one command, as words, does something that cannot be taken back.
function isRisky(all: Words, place: Place): boolean {
  if (place.nested > MOST_NESTED) return true;
  const [first = "", ...args] = commandIn(all);
  // `eval "git push"`: one word that holds a whole command.
  if (/\s/.test(first)) return riskyIn([first, ...args].join(" "), within(place));
  const program = baseName(first)
    .toLowerCase()
    .replace(/\.(exe|cmd|bat)$/, "");
  // `$NEXT` and `$(which git) push`: nobody knows the name before it runs.
  if (program.startsWith("$")) return true;
  if (program === "" || harmless.has(program) || all.some((word) => dryRun.test(word)))
    return false;
  if (deleters.has(program)) return deletesOutside(targetsOf(args), place.depth);
  if (program === "find") return find(args, place);
  if (program === "xargs") return xargs(args, place);
  const inner = innerText(program, args, within(place));
  if (inner) return riskyIn(...inner);
  const own = Object.hasOwn(programs, program) ? programs[program] : undefined;
  if (own) return own(args) || (inContainer.has(program) && startsRisky(args, place));
  if (packageManagers.has(program)) return packageManager(args, place);
  if (args[0] === "-m" && program.startsWith("python"))
    return isRisky(args.slice(1), within(place));
  if (alwaysRisky.has(program) || deletesData.test(args.join(" "))) return true;
  if (runsTargets.has(program)) {
    return targetsIn(args).some((word) => !word.includes("/") && isReleaseScript(word));
  }
  const names = withoutTestNames(args);
  if (isReleaseScript(program)) return true;
  if (names.some((word) => !word.includes("/") && isReleaseWord(word))) return true;
  // With all words, because what looks like the value of a flag may be the program: `sudo -s git push`.
  if (!scriptRunners.has(program)) return startsRisky(all, place);
  if (shells.has(program) && readsCommands(args)) return true;
  return scriptsIn(args).some((word) => isReleaseScript(baseName(word)));
}

// What a deleting command deletes: its words without flags and without `> file`.
const targetsOf = (args: Words) =>
  withoutFlags(args).filter(
    (word, index, words) =>
      !/^\d*&?[<>]/.test(word) && !/^\d*&?[<>]+$/.test(words[index - 1] ?? ""),
  );

// `echo "DROP TABLE users" | psql`: what a database is told may stand in the command before it.
const tellsDatabase = (text: string, commands: readonly Words[]) =>
  (deletesData.test(text) || emptiesTable.test(text)) &&
  commands.some((command) => databases.has(baseName(commandIn(command)[0] ?? "")));

// The name of a command comes out of another one: "`which git` push".
const nameInBackticks = /(^|[;&|(\n])\s*`/;

function riskyIn(text: string, from: Place): boolean {
  if (nameInBackticks.test(text)) return true;
  let { depth } = from;
  const commands = splitCommands(text);
  if (tellsDatabase(text, commands)) return true;
  return commands.some((command) => {
    if (command[0] === "cd") depth = depthAfter(command[1] ?? "~", depth);
    const inQuotes = command.some((word) =>
      word
        .split(COMMAND_IN_QUOTES)
        .slice(1)
        .some((inner) =>
          riskyIn(inner.split(END_OF_BACKTICKS)[0] ?? "", within({ ...from, depth })),
        ),
    );
    return inQuotes || isRisky(command, { ...from, depth });
  });
}

/** A longer command is not read any more. It counts as risky. */
export const LONGEST_COMMAND = 10_000;

/** Whether a command publishes, deploys, sends or deletes something outside the project folder. */
export const riskyCommand = (command: string): boolean =>
  command.length > LONGEST_COMMAND || riskyIn(command, { depth: 0, nested: 0 });

/** Whether a word is the name of a program whose commands we can judge, also inside a sentence. */
export const isKnownProgram = (word: string): boolean =>
  Object.hasOwn(programs, word) ||
  packageManagers.has(word) ||
  deleters.has(word) ||
  /^(npx|bunx)$/.test(word);
