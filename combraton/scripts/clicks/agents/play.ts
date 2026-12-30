// oxlint-disable effecttsgo/node-builtin-import -- Part of a small program that stands in for an agent, with no Effect runtime.
// What a made up agent does. A journey writes it into the project before it starts, so nothing is
// random and nothing waits for a clock.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { type McpServer, callTool } from "./mcp.ts";

/** Something an agent writes down for later agents, in the shape of the app's own tool. */
interface Note {
  readonly kind: "decision" | "finding" | "rejected";
  readonly by: "person" | "agent";
  readonly text: string;
  readonly files: readonly string[];
}

/** One thing that a made up agent does. */
export type Move =
  | { readonly do: "write"; readonly file: string; readonly text: string }
  | { readonly do: "run"; readonly command: string }
  /** Stays at a command until somebody stops the agent. */
  | { readonly do: "stayAtWork"; readonly command: string }
  | { readonly do: "say"; readonly text: string }
  /** Asks the person and waits. Then it says what the answer was, so that the page shows it. */
  | { readonly do: "ask"; readonly question: string; readonly answers: readonly string[] }
  /** Uses another one of the app's own tools, by its short name. */
  | {
      readonly do: "useTool";
      readonly name: string;
      readonly input: Readonly<Record<string, unknown>>;
    }
  /** Hands in the end of a step with the app's own tool, as a real agent does. */
  | {
      readonly do: "handIn";
      readonly result: string;
      readonly verdict?: "approved" | "sendBack";
      readonly mustChange?: string;
      readonly notes?: readonly Note[];
      readonly notChecked?: readonly string[];
      readonly made?: readonly { readonly path: string; readonly what: string }[];
    };

/**
 * What to do for each step, by its name on the card. "chat", "drawing" and "change" stand for a
 * message in a normal chat or in the one about a workflow, a new drawing and a change in words. The
 * first list is for the first time it is asked, and so on. The last one counts for every later time too.
 */
export type Play = Readonly<Record<string, readonly (readonly Move[])[]>>;

/** The file with the play in the root of the made up project. */
export const PLAY_FILE = "play.json";

/** How an agent shows what it does in the words of its own program. */
export interface Voice {
  readonly say: (text: string) => void;
  /** Gives back what the person answered. */
  readonly ask: (question: string, answers: readonly string[]) => Promise<string>;
  readonly write: (file: string, text: string) => void;
  /** Shows that a command has begun, and gives back how to show its end. */
  readonly command: (command: string) => (output: string, exitCode: number) => void;
  /** Shows a call of one of the app's tools, and gives back how to show its answer. */
  readonly tool: (name: string, input: object) => (answer: string) => void;
}

// The headings that the app writes into what it asks. They are copied here on purpose: when the app
// changes them, a real agent reads something else too.
function whatIsAsked(text: string): string {
  const step = /^# Your step: (.+)$/m.exec(text)?.[1];
  if (step !== undefined) return step;
  if (!text.startsWith("You draw workflows for Combraton.")) return "chat";
  return text.includes("\nWhat the person wants to be different\n") ? "change" : "drawing";
}

const askedIn = (home: string) => NodePath.join(home, "asked");

// Every start of the program is a new process, so the number of times is kept in the made up home.
function timesAsked(asked: string): number {
  const folder = askedIn(process.env.HOME ?? "");
  NodeFS.mkdirSync(folder, { recursive: true });
  const file = NodePath.join(folder, encodeURIComponent(asked));
  NodeFS.appendFileSync(file, "x");
  return NodeFS.statSync(file).size;
}

/** What the agents of this made up home were asked so far, by the names in the play. */
export const namesAsked = (home: string): readonly string[] =>
  NodeFS.existsSync(askedIn(home))
    ? NodeFS.readdirSync(askedIn(home)).map(decodeURIComponent).toSorted()
    : [];

/** The moves for what the app asks now. It fails when the play says nothing about it. */
export function movesFor(text: string, folder: string): readonly Move[] {
  const play = JSON.parse(NodeFS.readFileSync(NodePath.join(folder, PLAY_FILE), "utf8")) as Play;
  const asked = whatIsAsked(text);
  const times = play[asked];
  const moves = times?.[timesAsked(asked) - 1] ?? times?.at(-1);
  if (moves === undefined) throw new Error(`The play does not say what to do for "${asked}".`);
  return moves;
}

function runCommand(command: string, folder: string) {
  const { stdout, stderr, status } = NodeChildProcess.spawnSync("/bin/sh", ["-c", command], {
    cwd: folder,
    encoding: "utf8",
  });
  return { output: `${stdout}${stderr}`, exitCode: status ?? 1 };
}

// How a move uses one of the app's own tools.
function toolOf(move: Extract<Move, { do: "handIn" | "useTool" }>) {
  if (move.do === "useTool") return move;
  const { result, verdict, mustChange = "", notes = [], notChecked = [], made = [] } = move;
  const review = verdict === undefined ? {} : { verdict, mustChange };
  const input = { json: JSON.stringify({ result, notes, notChecked, made, ...review }) };
  return { name: "combraton_submit_output", input };
}

/** Does the moves one after another. It gives false when it was stopped before the last one. */
export async function perform(about: {
  readonly moves: readonly Move[];
  readonly folder: string;
  readonly voice: Voice;
  /** The app's own tools, once it has said where they are. */
  readonly server: McpServer | undefined;
  readonly stopped: AbortSignal;
}): Promise<boolean> {
  const { moves, folder, voice, server, stopped } = about;
  for (const move of moves) {
    if (stopped.aborted) return false;
    switch (move.do) {
      case "say":
        voice.say(move.text);
        break;
      case "ask":
        voice.say(`You answered: ${await voice.ask(move.question, move.answers)}`);
        break;
      case "write": {
        const file = NodePath.join(folder, move.file);
        NodeFS.mkdirSync(NodePath.dirname(file), { recursive: true });
        NodeFS.writeFileSync(file, move.text);
        voice.write(file, move.text);
        break;
      }
      case "run": {
        const ended = voice.command(move.command);
        const { output, exitCode } = runCommand(move.command, folder);
        ended(output, exitCode);
        break;
      }
      case "stayAtWork":
        voice.command(move.command);
        await new Promise((resolve) => stopped.addEventListener("abort", resolve));
        return false;
      case "handIn":
      case "useTool": {
        if (server === undefined) throw new Error("The app gave no address for its tools.");
        const { name, input } = toolOf(move);
        const answered = voice.tool(name, input);
        answered(await callTool(server, name, input));
      }
    }
  }
  return true;
}
