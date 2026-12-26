// oxlint-disable effecttsgo/node-builtin-import -- Part of a small program that stands in for an agent, with no Effect runtime.
// The numbers of the chats that the made up agents have saved. The real programs save a chat with its
// first message, and refuse to go on in one that they do not find.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

// Every start of the program is a new process, so the numbers are kept in the made up home.
const folder = NodePath.join(process.env.HOME ?? "", "chats");
const fileOf = (id: string) => NodePath.join(folder, encodeURIComponent(id));

/** Saves this chat, so that a later start of the program can go on in it. */
export function saveChat(id: string): void {
  NodeFS.mkdirSync(folder, { recursive: true });
  NodeFS.writeFileSync(fileOf(id), "");
}

/** Whether an earlier start of the program has saved this chat. */
export const isSaved = (id: string): boolean => NodeFS.existsSync(fileOf(id));
