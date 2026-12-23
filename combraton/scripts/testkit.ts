// oxlint-disable effecttsgo/node-builtin-import -- builds small git repositories on disk for the checks to read
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { afterAll } from "vite-plus/test";

const temporary = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "combraton-check-"));
afterAll(() => NodeFS.rmSync(temporary, { recursive: true, force: true }));

/** A new git repository that is deleted after the tests, with the two things tests do to it. */
export function temporaryRepository(name: string) {
  const root = NodePath.join(temporary, name);
  NodeFS.mkdirSync(root);
  const git = (...args: ReadonlyArray<string>) =>
    NodeChildProcess.execFileSync(
      "git",
      ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args],
      { cwd: root, encoding: "utf8" },
    );
  const write = (path: string, content: string) => {
    NodeFS.mkdirSync(NodePath.dirname(NodePath.join(root, path)), { recursive: true });
    NodeFS.writeFileSync(NodePath.join(root, path), content);
  };
  git("init", "--quiet", "--initial-branch=upstream-renamed");
  return { root, git, write };
}
