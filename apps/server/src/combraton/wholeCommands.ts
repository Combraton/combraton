// The commands that Codex asks about, as it sent them. A chat keeps only a text for the person, and the
// command and its folder cannot be told apart in it for sure.
import { replaceUnseen } from "@combraton/drawing";
import type { WholeCommand } from "@combraton/runner";
import type { RuntimeRequestId } from "@combraton-base/contracts";
import type * as CodexSchema from "effect-codex-app-server/schema";

type Asked = Pick<
  CodexSchema.CommandExecutionRequestApprovalParams,
  "approvalId" | "command" | "cwd" | "environmentId" | "kind" | "networkApprovalContext"
>;

// They live only as long as the app. After a restart the person is asked, which is always safe.
const known = new Map<string, WholeCommand>();
const MOST = 500;

const hidesNothing = (text: string) =>
  text.trim() !== "" && replaceUnseen(text, { anySpace: false }, () => "") === text;

/**
 * Keeps a command that is known as a whole. What Codex asks beyond a command in a folder of this
 * computer is left out: input for a program at work, a part of a command, and a way to the network.
 */
export function keepWholeCommand(requestId: RuntimeRequestId, asked: Asked): void {
  const { approvalId, command, cwd, environmentId, kind = "command" } = asked;
  const isHere = environmentId == null || environmentId === "local";
  const isMore = kind !== "command" || approvalId != null || asked.networkApprovalContext != null;
  if (!isHere || isMore || command == null || cwd == null) return;
  if (!hidesNothing(command) || !hidesNothing(cwd)) return;
  known.set(requestId, { command, folder: cwd });
  const oldest = known.keys().next().value;
  if (known.size > MOST && oldest !== undefined) known.delete(oldest);
}

/** The command of a request, if the text that the person sees shows exactly this and no more. */
export function wholeCommandOf(requestId: string, shown: string): WholeCommand | undefined {
  const whole = known.get(requestId);
  if (whole === undefined) return undefined;
  return shown === `${whole.command}\ncwd ${whole.folder}` ? whole : undefined;
}
