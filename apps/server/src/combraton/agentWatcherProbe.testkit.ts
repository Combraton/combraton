// oxlint-disable effecttsgo/node-builtin-import -- looks at the script outside of every layer
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { WATCHED_AGENT_SCRIPT } from "./agentWatcher.ts";

const said = 'echo "$c, $(($(date +%s) - a)) s, agent $(kill -0 $$ && echo there)" >> "$OUT"';
const again = (command: string) =>
  `echo '${command}' >> "$OUT"; a=$(date +%s); ${command}; c=$?; ${said};`;

/** What the waiting of the watcher does here: the same script, in a group of its own. */
export const probeTheWait = async () => {
  const folder = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "probe-"));
  const out = NodePath.join(folder, "out");
  const waits = [
    `a=$(date +%s); kill -TERM 0; sleep 5; c=$?; ${said}`,
    again('sleep 2 2>> "$OUT"'),
    again("sleep 2 3<&-"),
    again('sleep 2 > "$OUT.other"'),
    again("sleep 2 < /dev/zero"),
    'command -v sleep >> "$OUT"; grep Sig /proc/self/status >> "$OUT";',
  ].join(" ");
  const probed = WATCHED_AGENT_SCRIPT.replace("kill -TERM 0; sleep 5;", () => waits);
  // The script stops its group, so it goes on only as the leader of one.
  const leads = '[ "$(ps -o pgid= -p $$ | tr -d " ")" = "$$" ] || exit 9';
  const agent = ["/bin/sh", "-c", "trap '' TERM; while :; do sleep 0.1; done"];
  const child = NodeChildProcess.spawn(
    "/bin/sh",
    ["-c", `${leads}\n${probed}`, "probe", ".", ...agent],
    {
      detached: true,
      stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"],
      env: { PATH: "/usr/bin:/bin", OUT: out },
    },
  );
  const ended = new Promise<string>((resolve) =>
    child.once("exit", (code, signal) => resolve(`${code} ${signal}`)),
  );
  const [, , , server, gate] = child.stdio;
  if (gate && "end" in gate) gate.end("\n");
  // The agent has to be there and deaf before the server is gone.
  await new Promise((resolve) => NodeChildProcess.execFile("sleep", ["1"], resolve));
  server?.destroy();
  const how = await ended;
  const text = NodeFS.existsSync(out) ? NodeFS.readFileSync(out, "utf8") : "nothing";
  NodeFS.rmSync(folder, { recursive: true, force: true });
  return `ended ${how}\n${text}`;
};
