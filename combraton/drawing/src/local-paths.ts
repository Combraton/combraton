// Takes the paths of this computer out of words that leave it: a pull request and Telegram.
import { hidden } from "./secrets-values.ts";

// Where files lie on a computer. A path in a project, such as `/api/parcels`, is none of these.
const top =
  "Users|home|Volumes|private|tmp|var|opt|mnt|media|root|etc|usr|srv|Library|System|Applications|cygdrive";
// After a space a path goes on only when what follows holds a separator again.
const rest = String.raw`[^\s"'\u0060<>)\]]*(?: [^\s"'\u0060<>)\]/\\]*[/\\][^\s"'\u0060<>)\]]*)*`;
const localPaths = [
  new RegExp(String.raw`\bfile:/{1,3}${rest}`, "gi"),
  new RegExp(String.raw`(?<![A-Za-z0-9.:~/-])/(?:${top})(?![\w-])${rest}`, "g"),
  new RegExp(String.raw`(?<![A-Za-z0-9/])~[\w.-]*[/\\]${rest}`, "g"),
  new RegExp(String.raw`(?<!\w)[A-Za-z]:[/\\]${rest}`, "g"),
  new RegExp(String.raw`(?<!\\)\\\\[\w.-]+\\${rest}`, "g"),
];

/** The text without what looks like a path of a computer. A path in a project stays. */
export const withoutLocalPaths = (text: string): string =>
  localPaths.reduce((so, pattern) => so.replace(pattern, hidden), text);
