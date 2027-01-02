/** One spelling of T3's name, and our word for it. */
interface Rule {
  readonly find: RegExp;
  readonly ours: string | ((found: string) => string);
}

const inTheirCase = (ours: string) => (found: string) =>
  found === found.toUpperCase() ? ours.toUpperCase() : ours;

// Where a small `t3` starts a word: not inside one, but after `\n` in code, `%2F` in a link or the
// colour code of a terminal. `\t3` is a tab and a 3, while `\\t3` is a folder on Windows.
const START = String.raw`(?:(?<![A-Za-z0-9\\])|(?<=\\\\|\\[nrt]|%[0-9A-F]{2}|\[\d{1,2}m))`;
const small = (rest: string) => new RegExp(START + rest, "g");

/**
 * Our word for every spelling, from the longest name to the bare `T3`. Order matters: a rule sees
 * only what the rules above it left. No word of ours matches a rule, so a second run is a no-op.
 */
export const RULES: ReadonlyArray<Rule> = [
  // Their web addresses. Nobody can register `.invalid`, so nobody can catch what goes there.
  // In a pattern the dot has a backslash.
  { find: /(?<![\w-])t3(?=\\?\.codes(?![\w-]))/gi, ours: inTheirCase("combraton") },
  { find: /(?<=\bcombraton\\?\.)codes(?![\w-])/gi, ours: inTheirCase("invalid") },
  { find: /(?<![\w-])t3(\\?\.)(chat|gg|tools)(?![\w-])/g, ours: "$2$1combraton$1invalid" },
  {
    find: /(?<![\w-])t3(code|coderelay|tools)(\\?\.)com(?![\w-])/g,
    ours: "$1$2combraton$2invalid",
  },
  // Names that OpenCode puts before every tool. With the tool they may have 64 letters, no more, and
  // a person must not have a server that begins like them: the rules for OpenCode refuse `cmbu-*`.
  // They are spelled in full, with a sample of a thread, or as the start that a check looks for.
  {
    find: small(String.raw`t3-code-(?=[*<[]|\$\{Hex|[0-9a-f]{8}|(?:thread|web)_|/i)`),
    ours: "cmbr-",
  },
  { find: small("t3u-"), ours: "cmbu-" },
  // An AppImage runs from a folder that is named after the first six letters of its file.
  { find: /(?<=\.mount_)T3-(?:Cod)?/g, ours: "Combra" },
  // Their account on GitHub, so `pingdotgg/t3code` becomes our own `combraton/combraton`.
  { find: /pingdotgg/g, ours: "combraton" },
  { find: /pingdotgg/gi, ours: "Combraton" },
  // The packages. `@combraton/` is for those that we wrote ourselves.
  { find: /@t3tools(?![\w-])/g, ours: "@combraton-base" },
  // The theme that is named after their chat service. Its colour is pink.
  { find: /T3_CHAT(?=_(?:DARK_)?THEME)/g, ours: "PINK" },
  { find: /(?<=(?<!url: |AccountPage\()["'`])t3-chat(?=(?:-dark)?["'`])/g, ours: "pink" },
  { find: /(?<=id: "pink",\s+label: ")T3 Chat(?=")/g, ours: "Pink" },
  // Their two services, in sentences: "Turn on Connect".
  { find: /(?<!\w)T3(?:-|\s+)(?=(?:Connect|Chat)\b)/g, ours: "" },
  // A pattern for every way to write `t3-code`. We have one way.
  { find: /(?<![A-Za-z0-9])t3(?:\[[-_ ]+\]\??|_\?)code/g, ours: "combraton" },
  // Their company. A full stop stays where a new sentence follows.
  { find: /T3 Tools(?:,? Inc(?:\.(?!\s+[A-Z]))?)?(?![a-z])/g, ours: "Combraton" },
  // The Swedish "T3 Code's".
  { find: /T3 Codes(?![a-z])/g, ours: "Combratons" },
  // The product: T3CODE_HOME, T3 Code, T3CodeRelay, t3code, t3_code.
  { find: /T3_?CODE(?![A-Z0-9])/g, ours: "COMBRATON" },
  { find: /T3(?:(?:[_-]|%20|\+|\s+)?[Cc]ode|[Tt]ools)(?![a-z0-9])/g, ours: "Combraton" },
  { find: small("t3(?:[ _-]?code|tools)(?![a-z0-9])"), ours: "combraton" },
  // The short name, alone or in a longer word: T3_MCP_URL, hasT3Mcp, t3_thread_read, `t3 pair`.
  { find: /(?<![A-Z0-9])T3(?=_)|(?<=[A-Z]_)T3(?![A-Za-z0-9])/g, ours: "COMBRATON" },
  { find: /(?<![A-Z0-9])T3(?![a-z0-9])/g, ours: "Combraton" },
  { find: small("t3(?![a-z0-9])"), ours: "combraton" },
  // Words that T3 wrote together. A list, because `t3` with more letters is often no name at all.
  { find: small("t3(?=chat|co|connect|dev|dotgg|env|scoped|template|test)"), ours: "combraton" },
  { find: /(?<=__)t3(?=[a-z])/g, ours: "combraton" },
];

/** A place where T3's name stays, and why. */
interface Exception {
  readonly why: string;
  readonly path: RegExp;
  /** The words that stay. The whole file stays when there are none. */
  readonly words?: RegExp;
}

/** Everything that keeps T3's name. A name that is on no line here gets ours. */
export const EXCEPTIONS: ReadonlyArray<Exception> = [
  { why: "The MIT licence demands T3's copyright line.", path: /^LICENSE$/ },
  { why: "T3's rules for its own name and marks.", path: /^TRADEMARK\.md$/ },
  { why: "Licences of other people's packages.", path: /^third-party-licenses\// },
  { why: "`pnpm install` writes it.", path: /^pnpm-lock\.yaml$/ },
  {
    why: "Our guides. They say what we are built on, and which folder is T3 Code's.",
    path: /^(?:(?:AGENTS|CHANGELOG|CONTRIBUTING|README|ROADMAP)\.md$|scripts\/npm-launcher\/README\.md$|\.agents\/skills\/(?:run-combraton|take-a-t3-update)\/)/,
  },
  {
    why: "What we wrote for our own GitHub.",
    path: /^\.github\/(?:pull_request_template\.md|workflows\/combraton\.yml)$/,
  },
  { why: "These rules must know T3's names.", path: /^combraton\/upstream\// },
  {
    why: "Our own folder tells what is T3's. Only the names of packages change in it.",
    path: /^combraton\//,
    words: /t3tools\.com|(?<!@)t3|pingdotgg/gi,
  },
  {
    why: "Our own code inside T3's apps, where a comment or a sentence means T3 Code.",
    path: /^apps\/(?:server|web)\/src\/combraton\//,
    words: /T3 Code|T3's|T3 team/g,
  },
  {
    why: "The names of the code that keeps us out of T3's folder.",
    path: /./,
    words: /T3(?=_DATA_FOLDER|DataFolder|AgentHome)|t3(?=DataFolder|AgentHome)/g,
  },
  {
    why: "The same code, where it names the folder or the app it belongs to.",
    path: /^packages\/shared\/src\/t3DataFolder\.ts$|^apps\/server\/src\/combraton\/(?:dataFolder|refusalSentence|spawnWithoutT3AgentHomes|t3AgentHome|testHome)[\w.]*$/,
    words: /\.t3(?:-old)?(?![\w-])|T3 Code|T3CODE_HOME/gi,
  },
  // Careful: these patterns look at the words beside the name. After an edit of such a line, run the
  // script on our own tree. If it changes the line, the guard would guard the wrong folder.
  {
    why: "Lines of ours in T3's files that name the folder we stay out of.",
    path: /^(?:apps\/server\/src|scripts)\/.*(?:AgentSessionScanner(?:\.test)?|ClaudeMaintenance\.test|UsageService\.test|GitVcsDriverCore|build-npm-launcher\.test|npm-launcher\/(?:t3|combraton))\.m?[jt]s$/,
    words:
      /\.t3(?=", (?:"\.combraton|"codex"|DATA_FOLDER_NAME)| fold|\/claude`)|(?<=theirs = .{1,40}"|COMBRATON_HOME: "~\/|isFalse\(.{1,40}")\.t3/g,
  },
  {
    why: "The terminal's `.wasm` file asks for this name, and the script does not change such files.",
    path: /./,
    words: /t3_write_pty/g,
  },
  {
    why: "On Ubuntu both apps allow their browser with this file. Two names for one program would clash.",
    path: /./,
    words: /t3-chrome-headless-shell/g,
  },
  {
    why: "Speech libraries that T3 built. We download theirs.",
    path: /./,
    words: /pingdotgg(?=\/audio\.cpp)|T3(?= release` workflow)|t3(?=-\d{4}\.\d{2}\.\d{2})/g,
  },
  {
    why: "OpenAI writes this in every key. It is not T3's name.",
    path: /./,
    words: /T3(?=BlbkFJ)/g,
  },
  { why: "T3's note about its own fork of a package.", path: /^apps\/web\/deps\/README\.md$/ },
  {
    why: "The old name beside ours, where we read what a version before the new name wrote.",
    path: /^packages\/provider-core\/src\/server\/orchestrationInstructions(?:\.test)?\.ts$/,
    words: /(?<=combraton(?:\||_?", "))(?:t3_code|T3 Code)/gi,
  },
  {
    why: "Versions of other people's packages that T3 changed.",
    path: /./,
    words: /(?<=\d-)t3(?=\.\d)/g,
  },
  {
    why: "Short names that a minifier made up. A patch must match its package letter by letter.",
    path: /^patches\/@cursor__sdk@/,
    words: /T3|(?<!__)t3/g,
  },
  { why: "Pictures inside a text file.", path: /./, words: /(?<=;base64,)[A-Za-z0-9+/=]+/g },
];
