// oxlint-disable effecttsgo/node-builtin-import -- runs the shell script against small git repositories built on disk
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { afterAll, describe, expect, it } from "vite-plus/test";

const script = NodePath.join(import.meta.dirname, "import-upstream.sh");
const temporary = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "import-upstream-"));
afterAll(() => NodeFS.rmSync(temporary, { recursive: true, force: true }));

const identity = { NAME: "Test", EMAIL: "test@example.com" };
const env = {
  ...process.env,
  GIT_AUTHOR_NAME: identity.NAME,
  GIT_AUTHOR_EMAIL: identity.EMAIL,
  GIT_COMMITTER_NAME: identity.NAME,
  GIT_COMMITTER_EMAIL: identity.EMAIL,
  // The script fetches from GitHub. A test must fail there instead of going online.
  GIT_ALLOW_PROTOCOL: "file",
};

const git = (cwd: string, ...args: ReadonlyArray<string>) =>
  NodeChildProcess.execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();

const release = (cwd: string, tag: string) =>
  git(cwd, "commit", "--quiet", "--allow-empty", "-m", `upstream: T3 Code ${tag} (abc)`);

/** A clone that has `upstream` only on origin, like a fresh one. */
function freshClone(name: string) {
  const origin = NodePath.join(temporary, `${name}-origin`);
  git(temporary, "init", "--quiet", "--initial-branch=main", origin);
  git(origin, "commit", "--quiet", "--allow-empty", "-m", "start");
  git(origin, "switch", "--quiet", "--create", "upstream");
  release(origin, "v1.0.0");
  release(origin, "v2.0.0");
  git(origin, "switch", "--quiet", "main");
  const clone = NodePath.join(temporary, name);
  git(temporary, "clone", "--quiet", origin, clone);
  const scripts = NodePath.join(clone, "combraton/scripts");
  NodeFS.mkdirSync(scripts, { recursive: true });
  NodeFS.copyFileSync(script, NodePath.join(scripts, "import-upstream.sh"));
  return clone;
}

const run = (clone: string, tag: string) =>
  NodeChildProcess.spawnSync("bash", ["combraton/scripts/import-upstream.sh", tag], {
    cwd: clone,
    env,
    encoding: "utf8",
  });

describe("import-upstream.sh", () => {
  it("creates the local upstream branch from origin before it looks for the tag", () => {
    const clone = freshClone("fresh");

    const result = run(clone, "v2.0.0");

    expect(result.stdout).toContain("upstream already holds T3 Code v2.0.0");
    expect(result.status).toBe(0);
    expect(git(clone, "rev-parse", "upstream")).toBe(git(clone, "rev-parse", "origin/upstream"));
  });

  it("stops before downloading when the local branch lacks commits of origin/upstream", () => {
    const clone = freshClone("behind");
    git(clone, "branch", "upstream", "origin/upstream~1");

    const result = run(clone, "v3.0.0");

    expect(result.status).toBe(1);
    expect(result.stderr.trim()).toBe(
      "Stopped: your local upstream branch lacks commits of origin/upstream, so update it first with: git fetch origin upstream:upstream",
    );
  });
});
