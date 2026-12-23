// Puts our name on T3 Code while it is bundled, so T3's source, tests and translations stay as
// they are and an update of T3 costs nothing here.
import type { Plugin } from "vite-plus";

import { PRODUCT_NAME } from "./product.ts";

const COMMAND_NAME = PRODUCT_NAME.toLowerCase();

/** T3's name, also in a link, and as German and other catalogs join it: `T3-Code-Version`. */
const FULL_NAME = /T3(?:[ -]|%20)Code/g;

/** "T3 server" and the like. "T3 Connect", "T3 Chat" and "T3 Tools" are other things and stay. */
const SHORT_NAME =
  /(?<=^|\\n|[^\w./@-])T3(?=(?:['’]s)?[ -](?:[Ss]ervers?|home|[Tt]hreads?|environments?|tools?|sessions?|browser|headless|system|process|operations|project file|stops|could|requests)\b)/g;

const SUBCOMMANDS =
  "serve|app|pair|auth|environment|mcp|browser|project|thread|feedback|workflow|up|status|service|update|install|uninstall|theme|connect|triage|policy|trace|doctor|command|help|--help";

/** A command people copy: `t3 pair`, `npx t3 triage`, or `t3 ${name}` still to be filled in. */
const COMMAND = new RegExp(
  String.raw`(?<=^|\\n|[^\w./@-])(?:npx )?t3(?=(?: (?:${SUBCOMMANDS})\b)| \$\{)`,
  "g",
);

/** A screen element that holds the short name alone, such as the badge of a disk we use. */
const BADGE = /(?<=children: )"T3"/g;

/** The bare command in a sentence, as in "Same as `t3`." */
const QUOTED_COMMAND = /(?<=[A-Za-z] \\?`)t3(?=\\?`)/g;

/**
 * The bare word where T3's code means its command: the root of the command tree, a hint built from
 * parts, and the search for the command on PATH, where T3's own `t3` must not be taken for ours.
 */
const ROOT_COMMAND =
  /(?<=(?:Command\.make|resolveCommandPath)\()"t3"|(?<=commandPath: \[)"t3"|(?<=\[)"t3"(?=, ")|"t3"(?=,\s*"combraton help")/g;

/** "t3 or t3/ produces t3/add-search", the settings' example of a branch prefix. Ours is our name. */
const BRANCH_EXAMPLE = /(?<![\w./@-])t3(?=\/add-search|[^"'`]{0,40}?t3\/add-search)/g;

/** The two `--help` lines that use the command as the app's name. */
const HELP_PHRASE = /(?<=(?:a newer|Remove) )t3(?= )/g;

/** `code` with every visible spelling of T3's name and command replaced by ours. */
export function renameProduct(code: string): string {
  return code
    .replace(FULL_NAME, PRODUCT_NAME)
    .replace(SHORT_NAME, PRODUCT_NAME)
    .replace(BADGE, `"${PRODUCT_NAME}"`)
    .replace(COMMAND, COMMAND_NAME)
    .replace(QUOTED_COMMAND, COMMAND_NAME)
    .replace(BRANCH_EXAMPLE, COMMAND_NAME)
    .replace(HELP_PHRASE, COMMAND_NAME)
    .replace(ROOT_COMMAND, `"${COMMAND_NAME}"`);
}

/** Modules whose words are not ours to change: other people's packages and the credit line. */
const keepsItsWords = (id: string) =>
  id.includes("/node_modules/") || id.endsWith("/combraton/brand/credit.ts");

/**
 * The bundler plugin for the web app and the server. It works on builds only: a dev server finds
 * translations by the text as it runs, so renaming there would lose them.
 */
export function combratonNamePlugin() {
  return {
    name: "combraton:name",
    apply: "build",
    // After the translation compiler, which finds a translation by a hash of T3's English.
    enforce: "post",
    transform: {
      order: "post",
      handler(code: string, id: string) {
        if (keepsItsWords(id)) return undefined;
        const renamed = renameProduct(code);
        // Lines do not move, so the source map the module already has stays good enough.
        return renamed === code ? undefined : { code: renamed, map: null };
      },
    },
    transformIndexHtml: { order: "post", handler: renameProduct },
  } as const satisfies Plugin;
}
