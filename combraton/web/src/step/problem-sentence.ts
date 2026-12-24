import type { ChatProblem } from "../host.ts";

/** What went wrong, as one sentence. */
export function problemSentence({ kind, subject, exitCode }: ChatProblem): string {
  if (kind === "command") {
    const code = exitCode === null ? "" : ` with exit code ${exitCode}`;
    return `A command failed${code}: ${subject}`;
  }
  if (kind === "change") return `A change to ${subject} did not happen.`;
  if (kind === "told") return subject;
  return subject === "" ? "Something did not finish." : `${subject} did not finish.`;
}
