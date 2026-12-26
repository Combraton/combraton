// "Keep as a branch": a new branch in the person's repository. Their files, their index and the branch
// they are on stay as they are.
import { CallError } from "@combraton/drawing/views";
import type { BranchLook } from "@combraton/server";
import * as Effect from "effect/Effect";

import { type BranchFiles, branchFiles, findBoth } from "./branchFiles.ts";
import { type Difference, seenFrom } from "./folderDifference.ts";
import { askGit, failed, git, objectsIn, type Place } from "./folderGit.ts";
import { copyLargeFiles, refuseSmall, refuseWithoutLfs, smallTextsIn } from "./folderLfs.ts";

/** Something that the person has to do first. */
export const notYet = (message: string, nextAction: string) =>
  new CallError({ reason: "notNow", message, nextAction });

/** A name with its address, as git shows and takes it. */
interface Person {
  readonly name: string;
  readonly email: string;
}

const shown = ({ name, email }: Person) => `${name} <${email}>`;

/** One commit can be by two people: who wrote it, and who made the commit. */
const byLine = (author: string, committer: string) =>
  author === committer ? author : `${author}, committed by ${committer}`;

/** Who writes and who commits, as git itself would say it in this project. */
const peopleIn = Effect.fnUntraced(function* (project: Place) {
  const read = Effect.fnUntraced(function* (which: string) {
    // Without this setting, git makes an address of the name of the computer.
    const args = ["-c", "user.useConfigOnly=true", "var", which];
    const { exitCode, stdout } = yield* askGit({ cwd: project.top, args });
    const [, name = "", email = ""] = /^(.*) <(.*)> \d+ [-+]\d+$/.exec(stdout.trim()) ?? [];
    return exitCode === 0 && name !== "" && email !== "" ? { name, email } : null;
  });
  const author = yield* read("GIT_AUTHOR_IDENT");
  const committer = yield* read("GIT_COMMITTER_IDENT");
  if (author !== null && committer !== null) return { author, committer };
  return yield* notYet(
    "Git does not know your name and mail address yet, and a commit needs both.",
    'Run git config --global user.name "Your Name" and git config --global user.email you@example.com, then try again.',
  );
});

/** Whether the person's settings ask for signed commits. Ours has none: signing can ask for a password. */
const wantsSignature = (project: Place) =>
  Effect.map(
    askGit({ cwd: project.top, args: ["config", "--type=bool", "--get", "commit.gpgsign"] }),
    ({ stdout }) => stdout.trim() === "true",
  );

const isSigned = Effect.fnUntraced(function* (project: Place, commit: string) {
  const args = ["cat-file", "commit", commit];
  const [head = ""] = (yield* git({ cwd: project.top, args })).split("\n\n", 1);
  return /^gpgsig/m.test(head);
});

const BRANCH_FORMAT = [
  "%(objectname)",
  "%(refname:lstrip=2)",
  "%(tree) %(parent)",
  "%(contents)",
  "%(authorname) %(authoremail)",
  "%(committername) %(committeremail)",
];

/** The branch of the person that is one commit on this parent with just these files, or `null`. */
const branchWith = Effect.fnUntraced(function* (project: Place, tree: string, parent: string) {
  const format = `--format=${BRANCH_FORMAT.join("%00")}%00`;
  const args = ["for-each-ref", format, "refs/heads"];
  const parts = (yield* git({ cwd: project.top, args })).split("\0");
  const at = parts.findIndex(
    (part, index) => index % BRANCH_FORMAT.length === 2 && part === `${tree} ${parent}`,
  );
  if (at === -1) return null;
  const [commit = "", name = "", , message = "", author = "", committer = ""] = parts.slice(at - 2);
  return {
    commit: commit.replace(/^\n/, ""),
    name,
    message: message.trim(),
    by: byLine(author, committer),
  };
});

const LONGEST_NAME = 48;

/** Words as a part of a name. A path, an address and what looks like a key are left out. */
const nameOf = (words: string) => {
  const plain = words
    .normalize("NFKD")
    .split(/\s+/)
    .filter((word) => !/[/\\@~]|:./.test(word) && word.length <= 24)
    .join(" ")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");
  const cut = plain.slice(0, LONGEST_NAME).replace(/^-+|-+$/g, "");
  return cut === "" ? "changes" : cut;
};

/** A name that no branch has, here or in what git remembers of other places. */
const freeName = Effect.fnUntraced(function* (project: Place, words: string) {
  const list = ["for-each-ref", "--format=%(refname)", "refs/heads", "refs/remotes"];
  const refs = (yield* git({ cwd: project.top, args: list })).split("\n");
  // A disk may take two names for one when only their capital letters differ.
  const taken = refs.map((ref) => ref.replace(/^refs\/(heads|remotes\/[^/]+)\//, "").toLowerCase());
  const start = taken.includes("combraton") ? "combraton-" : "combraton/";
  const isTaken = (name: string) => taken.some((one) => one === name || one.startsWith(`${name}/`));
  const first = `${start}${nameOf(words)}`;
  for (let number = 2, name = first; ; number += 1) {
    if (!isTaken(name)) return name;
    name = `${first}-${number}`;
  }
});

const stateOf = ({ tree, parent }: BranchFiles) => `${tree} ${parent}`;

interface Which {
  readonly folder: string;
  readonly projectFolder: string;
}

const readBranch = Effect.fnUntraced(function* ({ folder, projectFolder }: Which) {
  const both = yield* findBoth(folder, projectFolder);
  const people = yield* peopleIn(both.project);
  yield* refuseWithoutLfs(both.run, both.project);
  return { people, made: yield* branchFiles(both) };
});

const howOf = ({ from, to }: Difference) =>
  from === null ? "added" : to === null ? "removed" : "changed";

/** What the branch of a run would hold now. Nothing in the person's repository changes. */
export const lookAtBranch = Effect.fn("combraton.branches.look")(function* (
  which: Which & { readonly words: string },
) {
  const { people, made } = yield* readBranch(which);
  const { project, parent, tree, files, patches } = made;
  // First the name: a branch that is made between the two is then found, and gets no second name.
  const free = yield* freeName(project, which.words);
  const kept = yield* branchWith(project, tree, parent);
  const title = ["log", "-1", "--no-show-signature", "--format=%s", parent, "--"];
  const signs = yield* wantsSignature(project);
  const look: BranchLook = {
    state: stateOf(made),
    files: files.map((file) => ({
      path: seenFrom(project, file.path),
      how: howOf(file),
      patch: patches.get(file.path) ?? null,
    })),
    uncommitted: made.uncommitted.map((path) => seenFrom(project, path)),
    leftOut: made.leftOut,
    after: (yield* git({ cwd: project.top, args: title })).trim(),
    by: kept?.by ?? byLine(shown(people.author), shown(people.committer)),
    branch: kept?.name ?? free,
    isKept: kept !== null,
    commit: kept?.commit ?? null,
    unsigned: signs && !(kept !== null && (yield* isSigned(project, kept.commit))),
    message: kept?.message ?? null,
  };
  return look;
});

/** Checks a name by git's own rules, before git ever takes it for anything else. */
const refuseName = Effect.fnUntraced(function* (project: Place, branch: string) {
  const args = ["check-ref-format", `refs/heads/${branch}`];
  const isGood =
    branch.length <= 200 &&
    branch !== "HEAD" &&
    !branch.startsWith("-") &&
    (yield* askGit({ cwd: project.top, args })).exitCode === 0;
  if (isGood) return;
  return yield* new CallError({
    reason: "wrongInput",
    message: "Git does not take this as the name of a branch.",
    nextAction: "Use letters, numbers, - and /, and no spaces.",
  });
});

/** Puts the new commit with its files into the person's repository. Nothing there names it yet. */
const bringCommit = Effect.fnUntraced(function* (made: BranchFiles, commit: string) {
  const { run, project, parent, files } = made;
  const paths = files.filter(({ to }) => to !== null).map(({ path }) => path);
  yield* refuseSmall(run, project, yield* smallTextsIn(run.top, paths, {}));
  // All that the run made and the project lacks, because git knows only small texts of them.
  yield* copyLargeFiles(run, project, project);
  const env = yield* objectsIn(project.objects, [run.objects]);
  const place = `${project.objects}/pack/pack`;
  const args = ["pack-objects", "--revs", "--quiet", "--non-empty", place];
  yield* git({ cwd: project.top, env, args, stdin: `${commit}\n^${parent}\n` });
});

/**
 * Makes the branch when it would hold just what the person saw. Git itself makes sure that no branch
 * of this name is there, in the same moment. A second click gives the branch of the first one.
 */
export const keepBranch = Effect.fn("combraton.branches.keep")(function* (
  what: Which & { readonly seen: string; readonly branch: string; readonly message: string },
) {
  const { branch, message, seen } = what;
  const { people, made } = yield* readBranch(what);
  const { project, env, tree, parent } = made;
  if (stateOf(made) !== seen) return { result: "notSeen" } as const;
  yield* refuseName(project, branch);
  const there = yield* branchWith(project, tree, parent);
  if (there?.name === branch) return { result: "kept", branch, commit: there.commit } as const;
  const { author, committer } = people;
  const person = {
    GIT_AUTHOR_NAME: author.name,
    GIT_AUTHOR_EMAIL: author.email,
    GIT_COMMITTER_NAME: committer.name,
    GIT_COMMITTER_EMAIL: committer.email,
  };
  const args = ["commit-tree", tree, "-p", parent, "-F", "-"];
  const call = { cwd: project.top, env: { ...env, ...person }, args, stdin: `${message}\n` };
  const commit = (yield* git(call)).trim();
  yield* bringCommit(made, commit);
  const ref = `refs/heads/${branch}`;
  const nothing = "0".repeat(commit.length);
  const update = ["update-ref", "-m", "branch: Created by Combraton", ref, commit, nothing];
  const { exitCode, stderr } = yield* askGit({ cwd: project.top, args: update });
  if (exitCode === 0) return { result: "kept", branch, commit } as const;
  if (/already exists|cannot create|exists; cannot/.test(stderr)) {
    return { result: "taken" } as const;
  }
  return yield* failed("Git could not make the branch. Nothing else changed.", stderr);
});
