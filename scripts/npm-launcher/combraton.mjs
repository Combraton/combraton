#!/usr/bin/env node
// What `npx combraton` starts. An old Node must be able to read this file, so that it can say what is
// missing. So it holds nothing else, and no new syntax. The rest is in start.mjs.
const [major, minor] = process.versions.node.split(".").map(Number);

if (major < 20 || (major === 20 && minor < 11)) {
  process.stderr.write(
    `combraton: this needs Node 20.11 or newer, and here is Node ${process.versions.node}. You can get it at https://nodejs.org\n`,
  );
  process.exitCode = 1;
} else {
  void import("./start.mjs");
}
