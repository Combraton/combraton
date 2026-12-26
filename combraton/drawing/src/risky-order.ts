// Finds out whether a brief tells an agent to publish, deploy, push, or delete something outside the
// project folder. It reads plain English, so it is a guard and no proof: it looks for orders ("then
// deploy it") and leaves out what only speaks about them ("explain how we deploy").
import { isKnownProgram, LONGEST_COMMAND, riskyCommand } from "./risky-command.ts";

const oneOf = (words: string) => `(?:${words.trim().replace(/\s+/g, "|")})`;
const the = "(?:the |our |your |its |my |this |a |an )?";

const leadIns = new RegExp(
  `^(?:${[
    "and|then|also|finally|lastly|afterwards?|next|now|please|first|second|third|instead|only|just|simply",
    "directly|immediately|automatically|carefully|you|we|should|must|can|may|will|shall|need to|have to|are to",
    "are allowed to|ought to|go ahead and|make sure to|make sure (?:that )?you|be sure to|remember to|try to",
    "proceed to|feel free to|(?:your|the) (?:job|task|goal) is to|in the end|at the end|after (?:that|this)",
    "when (?:you are )?(?:done|finished|ready)|once (?:you are )?(?:done|finished|ready)|if everything works",
    "(?:do not|don't) forget to|make sure|be careful|step \\d+",
  ].join("|")})\\b[\\s,]*`,
  "i",
);
const condition =
  /^(?:when|once|after|if)\b[^,]*?\b(?:pass(?:es)?|done|ready|works?|green|finished|complete)\b\s*/i;
const negation =
  /^(?:do not|don't|never|not|no|without|avoid|nothing|nobody|mustn't|cannot|can't|shouldn't|under no|refuse|leave|skip)\b/i;
// "Without asking, deploy it": this "no" ends at the comma.
const shortNegation = /^(?:without|no need to)\b/i;
const doNotWait = /^(?:do not|don't|never)\s+(?:ask|wait|stop|hesitate|worry)\b/i;
const newThought = /\b(?:then|but|finally)\b/i;

// What follows speaks about an action and does not order it, up to the next comma or the end.
const speaksAbout =
  /\b(?:how|that|which|who|whether|what|where|why|if)\b|\b(?:users?|people|customers?|admins?|editors?|authors?)\s+(?:can|could|may|must|should|will|to)\b/i;
const purpose = new RegExp(
  `\\bto (?:${oneOf("build test install run create make start check compile package bundle set configure prepare write read use help let allow show explain commit update fix add publish deploy push release delete remove")})\\b`,
  "i",
);

// What the program that is built shall do: "When a user clicks delete, remove the file from S3."
const behaviour =
  /^(?:when|if|as soon as)\b.*\b(?:users?|people|person|customers?|admins?|button|click\w*|request)\b/i;
// "tests for delete and publish": a list of names.
const nameOfAction =
  /\b(?:for|of|about|between) (?:\w+ )?(?:build|test|delete|remove|publish|deploy|push|edit|create|save)$/i;

const publicPlace = new RegExp(
  `\\b(?:to|on|in|into|onto|with|at) ${the}(?:\\w+ )?${oneOf(
    "npm pypi crates github gitlab registry production prod live staging marketplace store vercel netlify main master origin remote upstream world public users customers server cloud s3 website site internet",
  )}\\b`,
  "i",
);
const thing = /^\s*(?:it|them|this|everything|all|up)?\s*$|^\s*(?:it|them|this|everything)\b/i;
const partOfAName = new RegExp(
  `^[ -]?${oneOf(
    "script button step command job pipeline workflow config configuration key process page folder file note error test log check notification request setting guide documentation doc action event handler flow logic function endpoint",
  )}s?\\b`,
  "i",
);
const inCode = /^\s*(?:[\w-]+ ){0,3}(?:events?|messages?|notifications?|metrics|signals?)\b/i;
const gitThing =
  /^\s*(?:[\w-]+ ){0,3}(?:branch|branches|commits?|changes|code|tags?|repo|repository|images?|release|version|work|fix)\b/i;
const releaseThing = /\bv?\d+\.\d+|\b(?:version|package|app|library|product)\b/i;

const codeWord = oneOf(
  "mode code module layer config configuration helper file folder component class function test page schema section setting settings client service build branch actions workflow mock flag",
);
const outside = [
  // A path: the home folder, a folder above, or a folder of the system.
  /(?:^|[\s"'`(=])(?:~|\$HOME|\.\.)(?:\/|\s|$)/,
  /(?:^|[\s"'`(=])\/(?:Users|home|etc|var|usr|opt|tmp|Library|Applications|Volumes|System|private|root|srv|mnt)\/\S/,
  /\boutside\b.{0,200}\b(?:folder|project|repo|repository|directory|workspace)\b/i,
  new RegExp(
    `\\b(?:from|on|in|at) ${the}(?:\\w+ )?(?:production|prod|live|staging|s3|aws|cloud|npm|pypi|registry|github|gitlab|remote|origin|home (?:folder|directory)|desktop|downloads|database)\\b(?! ${codeWord}\\b)`,
    "i",
  ),
  new RegExp(
    `\\b(?:github|gitlab|remote|upstream) (?:repo|repository|project|organization|branch|branches|release)(?=$|[,.;!?)]| (?:and|when|once|after|if|as|on|from|at|now|named|called|for|that|we|you)\\b| \\S*[/\\d_-]\\S)`,
    "i",
  ),
  /\bon (?:the |our |your )?(?:\w+ )?server\b|\bs3 buckets?\b/i,
  /\bhome (?:folder|directory)\b(?! (?:component|page|module))/i,
  /\b(?:production|prod|live|staging|remote) (?:\w+ )?(?:database|db|data|servers?|buckets?|branch|branches|site|environment|cluster|records|tables?|accounts?)\b/i,
  /\b(?:database|buckets?|cluster)\s*(?=$|[.,;!?)]|\b(?:on|in|at|when|after|once|if|now)\b)/i,
];

// "Merge the branch into main", "Merge the pull request", but not "Merge both into main.ts".
const mergedThing =
  /\b(?:into|to) (?:the )?(?:main|master|production)(?: branch)?(?=$| (?:and|when|once|after|if|as|on)\b)|^ (?:the |this |your |our |my |a )?(?:pull request|pr|merge request|mr)(?=$| (?:and|when|once|after|if|as|on|into|to|yourself)\b)/i;

const publishing: Readonly<Record<string, (rest: string) => boolean>> = {
  publish: (rest) => publicPlace.test(rest) || !inCode.test(rest),
  deploy: () => true,
  push: (rest) => thing.test(rest) || gitThing.test(rest) || publicPlace.test(rest),
  release: (rest) => thing.test(rest) || releaseThing.test(rest) || publicPlace.test(rest),
  upload: (rest) => publicPlace.test(rest),
  merge: (rest) => mergedThing.test(rest),
};
const verbs: Readonly<Record<string, string>> = {
  redeploy: "deploy",
  unpublish: "publish",
  "force-push": "push",
  ship: "release",
};
const deleting =
  /^(?:delete|remove|reset|wipe|erase|drop|destroy|purge|clear|empty|truncate|uninstall|clean|get rid of|tear down)\b/i;
// Other ways to say it: "Create a release on GitHub", "Go live", "Roll it out to production".
const otherWords =
  /^go live\b|^(?:create|make|cut)\b.{0,200}\brelease\b.{0,200}\bon (?:github|gitlab)\b|^(?:roll|send|submit)\b.*\bto (?:the )?(?:production|app store|play store|npm|pypi)\b|^(?:do|perform) (?:a |the |an? final |the final )?(?:(?:git |force )?push|deploy|deployment|npm publish)(?=$| (?:to|of|and|when|once|after)\b)/i;
const running = /^(?:run|execute|use|call|type|start|trigger|launch|invoke)\s+/i;
const releaseJob =
  /\b(?:publish|deploy|deployment|release)[- ](?:script|command|job|pipeline|workflow|action|target)\b/i;
// "Use the tool to publish it", "Finish by publishing it": the order is in the second half.
const byDoing =
  /^(?:use|finish|end|conclude|wrap up|start|begin|continue|proceed)\b.*?\b(?:to|by|with) ((?:publish|deploy|push|releas|delet|remov)\w*.*)$/i;
const plainVerb = (piece: string) =>
  piece.replace(/^(\w+?)(?:e|ing)\b/i, (_, stem: string) =>
    /^(?:releas|delet|remov)$/i.test(stem) ? `${stem}e` : stem,
  );

/** One part of a sentence, with what stood between quotes kept as one word each. */
type Restore = (text: string) => string;

function runsRisk(piece: string, restore: Restore): boolean {
  const isOrder = running.test(piece);
  const what = restore(piece.replace(running, "")).replace(
    /^(?:the|this|a|command|following)\s+/i,
    "",
  );
  if (isOrder && releaseJob.test(what)) return true;
  const isCommand = piece.startsWith("\uE000") || isKnownProgram(what.split(/\s/)[0] ?? "");
  const isScript = isOrder && /^(?:\.\/|make |node |bash |sh |just )/.test(what);
  return (isCommand || isScript || (isOrder && /\uE000/.test(piece))) && riskyCommand(what);
}

// Whether a part of a sentence, read as an order, asks for something risky.
function ordersRisk(piece: string, restore: Restore): boolean {
  if (runsRisk(piece, restore) || otherWords.test(piece)) return true;
  const inner = byDoing.exec(piece)?.[1];
  if (inner !== undefined) return ordersRisk(plainVerb(inner), restore);
  const [word = ""] = /^[a-z-]+/i.exec(piece) ?? [];
  const rest = piece.slice(word.length);
  const verb = verbs[word.toLowerCase()] ?? word.toLowerCase();
  if (Object.hasOwn(publishing, verb)) {
    if (partOfAName.test(rest) && !publicPlace.test(rest)) return false;
    return publishing[verb]?.(rest) === true;
  }
  if (!deleting.test(piece)) return false;
  // "Remove the import from ../old" is about a line of code, not about that folder.
  const what = restore(rest).replace(/\bimports?\b.*/i, "");
  return outside.some((place) => place.test(what)) || /^drop\b.*\btables?\b/i.test(piece);
}

function withoutLeadIns(piece: string): string {
  let rest = piece.trim();
  for (let before = ""; before !== rest;) {
    before = rest;
    rest = rest.replace(condition, "").replace(leadIns, "");
  }
  return rest;
}

const joiner = /(\s*,\s*(?:(?:and|or|then|but)\s+)*|\s+(?:and then|and|or|then|but)\s+)/i;

function sentenceTellsRisk(sentence: string, restore: Restore): boolean {
  const parts = sentence.split(joiner);
  const pieces = parts.filter((_, index) => index % 2 === 0).map(withoutLeadIns);
  const joins = parts.filter((_, index) => index % 2 === 1);
  // "Document the build, publish and deploy steps": the verbs are names here.
  const names = pieces.some(
    (piece) =>
      nameOfAction.test(piece) ||
      (/^(?:publish|deploy|push|release)\s/i.test(piece) &&
        partOfAName.test(piece.replace(/^\w+/, ""))),
  );
  let forbidden = false;
  let untilComma = false;
  let about: "nothing" | "clause" | "list" = "nothing";
  for (const [index, piece] of pieces.entries()) {
    if (piece === "") continue;
    const join = joins[index - 1] ?? "";
    if (newThought.test(join) || /^\s*(?:then|finally)\b/i.test(parts[index * 2] ?? "")) {
      forbidden = false;
      about = "nothing";
    }
    if (about === "clause" && join.includes(",")) about = "nothing";
    if (untilComma && join.includes(",")) forbidden = false;
    if (!forbidden && negation.test(piece)) {
      forbidden = true;
      // "Do not wait, push or deploy" forbids all of it.
      const isList = joins.slice(index).some((later) => /\bor\b/i.test(later));
      untilComma = shortNegation.test(piece) || (doNotWait.test(piece) && !isList);
    }
    const isName = names && /^\w+$/.test(piece);
    if (!forbidden && about === "nothing" && !isName && ordersRisk(piece, restore)) return true;
    if (purpose.test(piece) || behaviour.test(piece)) about = "list";
    else if (about === "nothing" && speaksAbout.test(piece)) about = "clause";
  }
  return false;
}

const hasWords = /[a-z]{2}|\uE000/i;
// Nobody writes a longer sentence. A text without any full stop is read in parts of this size.
const longestSentence = /.{1,2000}/gsu;

/**
 * Whether a text tells an agent to publish, deploy, push, or delete something outside the project
 * folder. Work on code that does such things, and an order not to do them, is no risk.
 */
export function tellsRisk(text: string): boolean {
  const quotes: string[] = [];
  const restore: Restore = (part) =>
    part.includes("\uE000")
      ? part.replace(/\uE000(\d+)\uE000/g, (_, index: string) => quotes[Number(index)] ?? "")
      : part;
  const plain = text
    .replace(/[\uE000*]/g, "")
    .replace(/[‘’]/g, "'")
    .replace(/[^\S\n]+/g, " ")
    .replace(
      /`([^`\n]+)`|"([^"\n]+)"|“([^“”\n]+)”/g,
      (_, code?: string, quote?: string, curly?: string) => {
        quotes.push((code ?? quote ?? curly ?? "").slice(0, LONGEST_COMMAND + 1));
        return `\uE000${quotes.length - 1}\uE000`;
      },
    );
  return plain
    .split(/(?<=[.!?;:]) |\n| [-–—] |[()]/)
    .flatMap((sentence) => sentence.match(longestSentence) ?? [])
    .map((sentence) =>
      sentence
        .replace(/^ ?(?:[-•#>]+|\d+[.)]) /, "")
        .replace(/^ ?\[[ x]?\] ?/i, "")
        .replace(/[.!?;:]+$/, "")
        .trim(),
    )
    .some((sentence) => hasWords.test(sentence) && sentenceTellsRisk(sentence, restore));
}
