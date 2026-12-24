// Finds commands that publish, deploy or delete something outside the project folder. It reads the
// command as text, so it cannot see what a script does inside. When it cannot tell, it says yes.

type Words = readonly string[];

const has = (words: Words, ...wanted: Words) => words.some((word) => wanted.includes(word));
const withoutFlags = (words: Words) => words.filter((word) => !word.startsWith("-"));

/** Cuts a shell text into its commands, and each command into words. Quotes are followed. */
export function splitCommands(text: string): readonly Words[] {
  const commands: string[][] = [];
  let command: string[] = [];
  let word: string | null = null;
  let quote = "";
  const endWord = () => {
    if (word !== null) command.push(word);
    word = null;
  };
  const endCommand = () => {
    endWord();
    if (command.length > 0) commands.push(command);
    command = [];
  };
  for (let index = 0; index < text.length; index += 1) {
    const sign = text.charAt(index);
    if (sign === "\\" && quote !== "'") {
      index += 1;
      if (text.charAt(index) !== "\n") word = (word ?? "") + text.charAt(index);
    } else if (quote !== "") {
      if (sign === quote) quote = "";
      else word = (word ?? "") + sign;
    } else if (sign === '"' || sign === "'") {
      quote = sign;
      word ??= "";
    } else if (sign === "&" && (word?.endsWith(">") || text.charAt(index + 1) === ">")) {
      word = (word ?? "") + sign;
    } else if (/[;&|()`\n]/.test(sign)) endCommand();
    else if (/\s/.test(sign)) endWord();
    else word = (word ?? "") + sign;
  }
  endCommand();
  return commands;
}

// How many folders below the project folder a path ends, seen from `depth`. Below 0 it is outside,
// and stays there. A path that starts with a variable or a blank can lead anywhere.
function depthAfter(path: string, depth: number): number {
  const inside = path.replace(/^\$\{?PWD\}?(?=\/|$)/, ".");
  if (/^([~/$\\]|\{\{|[a-z]:)/i.test(inside)) return -1;
  let now = depth;
  for (const part of inside.split("/")) {
    if (now < 0) return now;
    if (part === "..") now -= 1;
    else if (part !== "" && part !== ".") now += 1;
  }
  return now;
}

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
const scriptRunners = new Set(
  "node bash sh zsh python python3 deno tsx ts-node ruby php make just task rake".split(" "),
);
const before = new Set(
  "then do else if while until ! { time sudo env command exec nohup npx bunx pnpx xvfb-run".split(
    " ",
  ),
);

// The first word that is no flag, without the values of git's own flags.
function gitCommand(args: Words): string | undefined {
  return args.find(
    (word, index) => !word.startsWith("-") && !has(["-C", "-c"], args[index - 1] ?? ""),
  );
}

const infrastructure = (args: Words) =>
  has(
    args,
    ..."apply delete destroy install uninstall upgrade rollback replace create scale up patch remove drain".split(
      " ",
    ),
  );
const cloud = (args: Words) => {
  const plain = withoutFlags(args);
  const last = plain.at(-1) ?? "";
  return (
    plain.some((word) => /^(rm|rb|del|delete|remove|purge|destroy|terminate)([_-]|$)/.test(word)) ||
    (has(plain, "sync", "cp", "mv", "copy") && /^\w+:/.test(last))
  );
};
const copyFar = (args: Words) => /^[^/]+:/.test(withoutFlags(args).at(-1) ?? "");
const containers = (args: Words) =>
  has(args, "push", "--push", "prune", "rm", "rmi") ||
  (has(args, "down") && has(args, "-v", "--volumes"));

// Programs with their own words for publishing and deleting. The answer is final for them.
const programs: Readonly<Record<string, (args: Words) => boolean>> = {
  git: (args) => {
    const command = gitCommand(args);
    if (command === "push") return !has(args, "-n");
    if (command === "reset") return has(args, "--hard");
    if (command === "clean") return !args.some((word) => /^-[a-z]*n/.test(word));
    return command === "branch" && has(args, "-D");
  },
  gh: (args) =>
    /^(release (create|delete|edit|upload)|repo (delete|archive)|pr (create|merge|close)|workflow run)/.test(
      withoutFlags(args).join(" "),
    ),
  docker: containers,
  podman: containers,
  kubectl: infrastructure,
  helm: infrastructure,
  terraform: infrastructure,
  tofu: infrastructure,
  pulumi: infrastructure,
  aws: cloud,
  gcloud: (args) => cloud(args) || has(args, "deploy"),
  az: cloud,
  gsutil: cloud,
  rclone: cloud,
  rsync: copyFar,
  scp: copyFar,
  twine: (args) => has(args, "upload"),
  gem: (args) => has(args, "push", "yank"),
  goreleaser: (args) => has(args, "release"),
  vercel: (args) =>
    withoutFlags(args).length === 0 ||
    has(args, "--prod", "deploy", "remove", "rm", "promote", "rollback", "alias", "redeploy"),
  dotnet: (args) => has(args, "push", "delete"),
  eas: (args) => has(args, "submit", "update"),
  heroku: (args) => args.some((word) => /:(release|destroy|reset)$/.test(word)),
  prisma: (args) => has(args, "reset", "deploy"),
  "redis-cli": (args) => args.some((word) => /^flush(all|db)$/i.test(word)),
  curl: (args) =>
    /(-X ?|--request[ =])DELETE\b/.test(args.join(" ")) &&
    !/localhost|127\.0\.0\.1/.test(args.join(" ")),
};

const takesValue = new Set("--filter -F --workspace -w --prefix --dir -C --cwd".split(" "));
// `npm run deploy`, `pnpm publish`, but not `npm test deploy`: what follows a test are its files.
function packageManager(args: Words, depth: number): boolean {
  const end = args.indexOf("--");
  const own = (end < 0 ? args : args.slice(0, end)).filter(
    (word, index) => !word.startsWith("-") && !takesValue.has(args[index - 1] ?? ""),
  );
  const run = own.findIndex((word) => has(["exec", "dlx", "x"], word));
  if (run >= 0) return isRisky(args.slice(args.indexOf(own[run] ?? "") + 1), depth);
  const test = own.findIndex((word) => word === "t" || onlyLooks.test(word));
  return (test < 0 ? own : own.slice(0, test)).some(isReleaseScript);
}

const deletesData = /\b(drop\s+(table|database|schema)|truncate\s+table|delete\s+from)\b/i;
const dryRun = /^--dry-?run(=(?!none$|false$).*)?$/i;
const baseName = (word: string) => word.split("/").at(-1) ?? "";

// Whether one command, as words, does something that cannot be taken back.
function isRisky(all: Words, depth: number): boolean {
  let start = all.findIndex(
    (word, index) =>
      !(
        before.has(word) ||
        /^\w+=/.test(word) ||
        (index > 0 && word.startsWith("-")) ||
        has(["-u", "-g"], all[index - 1] ?? "")
      ),
  );
  if (start < 0) start = all.length;
  const program = baseName(all[start] ?? "").toLowerCase();
  const args = all.slice(start + 1);
  if (program === "" || harmless.has(program) || all.some((word) => dryRun.test(word)))
    return false;
  if (deleters.has(program)) return deletesOutside(targetsOf(args), depth);
  if (program === "find") {
    const deletes = has(args, "-delete") || args.some((word) => deleters.has(word));
    const flag = args.findIndex((word) => word.startsWith("-"));
    return deletes && args.slice(0, flag).some((path) => depthAfter(path, depth) < 0);
  }
  if (program === "xargs") return args.some((word) => deleters.has(baseName(word)));
  if (program === "ssh") return riskyIn(args.slice(1).join(" "), -1);
  const inline = args.findIndex((word) => /^-\w*c$/.test(word));
  if (/^(ba|z|da)?sh$/.test(program) && inline >= 0) return riskyIn(args[inline + 1] ?? "", depth);
  const own = Object.hasOwn(programs, program) ? programs[program] : undefined;
  if (own) return own(args);
  if (packageManagers.has(program)) return packageManager(args, depth);
  if (args[0] === "-m" && program.startsWith("python")) return isRisky(args.slice(1), depth);
  if (alwaysRisky.has(program) || deletesData.test(args.join(" "))) return true;
  const names = withoutFlags(args);
  // `cargo test publish`: the words after "test" say which tests.
  if (names[0] === "test" && !scriptRunners.has(program)) return false;
  if (scriptRunners.has(program) && isReleaseScript(baseName(names[0] ?? ""))) return true;
  return (
    isReleaseScript(program) || names.some((word) => !word.includes("/") && isReleaseWord(word))
  );
}

// What a deleting command deletes: its words without flags and without `> file`.
const targetsOf = (args: Words) =>
  withoutFlags(args).filter(
    (word, index, words) =>
      !/^\d*&?[<>]/.test(word) && !/^\d*&?[<>]+$/.test(words[index - 1] ?? ""),
  );

function riskyIn(text: string, from: number): boolean {
  let depth = from;
  return splitCommands(text).some((command) => {
    if (command[0] === "cd") depth = depthAfter(command[1] ?? "~", depth);
    const inQuotes = command.some((word) => {
      const inner = word.indexOf("$(");
      return inner >= 0 && riskyIn(word.slice(inner + 2), depth);
    });
    return inQuotes || isRisky(command, depth);
  });
}

const LONGEST_COMMAND = 10_000;

/** Whether a command publishes, deploys or deletes something outside the project folder. */
export const riskyCommand = (command: string): boolean =>
  command.length > LONGEST_COMMAND || riskyIn(command, 0);

/** Whether a word is the name of a program whose commands we can judge, also inside a sentence. */
export const isKnownProgram = (word: string): boolean =>
  Object.hasOwn(programs, word) ||
  packageManagers.has(word) ||
  deleters.has(word) ||
  /^(npx|bunx)$/.test(word);
