// What the disk of Windows refuses for a moment.
// oxlint-disable effecttsgo/node-builtin-import -- the test holds a real file open from outside
import * as NodeChildProcess from "node:child_process";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { onWindows } from "@combraton/runner/testing";
import { expect, it } from "@effect/vitest";

import { writeWhole } from "./folderDisk.ts";

// Mac and Linux rename a file that another program has open.
it.skipIf(!onWindows)("writes over a file as soon as another program lets go of it", async () => {
  const folder = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "held "));
  const [file, next] = [NodePath.join(folder, "a.txt"), NodePath.join(folder, "b.txt")];
  await NodeFSP.writeFile(file, "old");
  await NodeFSP.writeFile(next, "next");
  const hold = `$f = [IO.File]::Open('${file}', 'Open', 'Read', 'None'); 'held'; [Console]::In.ReadLine(); Start-Sleep -Milliseconds 300; $f.Close()`;
  const holder = NodeChildProcess.spawn("powershell.exe", ["-NoProfile", "-Command", hold]);
  const ended = new Promise((resolve) => holder.once("close", resolve));
  await new Promise((resolve) => holder.stdout.once("data", resolve));
  await expect(NodeFSP.rename(next, file)).rejects.toThrow(/EPERM|EACCES|EBUSY/);
  holder.stdin.end("\n");
  await writeWhole(file, "new");
  expect(await NodeFSP.readFile(file, "utf8")).toBe("new");
  await ended;
  await NodeFSP.rm(folder, { recursive: true });
});
