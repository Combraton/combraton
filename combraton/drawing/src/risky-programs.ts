// Programs with their own words for publishing, sending and deleting: which of their commands cannot
// be taken back.
import { has, withoutFlags, type Words } from "./shell-text.ts";

const infrastructure = (args: Words) =>
  has(
    args,
    ..."apply delete destroy install uninstall upgrade rollback replace create scale up patch remove rm drain restart undo set edit label annotate taint cordon expose autoscale exec run import push".split(
      " ",
    ),
  );
const cloud = (args: Words) => {
  const plain = withoutFlags(args);
  const last = plain.at(-1) ?? "";
  return (
    has(plain, "deploy") ||
    plain.some((word) => /^(rm|rb|del|delete|remove|purge|destroy|terminate)([_-]|$)/.test(word)) ||
    (has(plain, "sync", "cp", "mv", "copy") && /^\w+:/.test(last))
  );
};
const copyFar = (args: Words) => /^[^/]+:/.test(withoutFlags(args).at(-1) ?? "");
const containers = (args: Words) =>
  has(args, "push", "--push", "prune", "rm", "rmi") ||
  (has(args, "down") && has(args, "-v", "--volumes"));

// What follows a flag: `-X POST`, `-XPOST`, `--request POST` or `--request=POST`.
function valueOf(args: Words, flag: RegExp): string | undefined {
  const index = args.findIndex((word) => flag.test(word));
  if (index < 0) return undefined;
  return (args[index] ?? "").replace(flag, "").replace(/^=/, "") || args[index + 1];
}

const onlyReads = /^(get|head|options)$/i;
// Whether a request changes something at the other end: by its method, or because it carries data.
function sends(args: Words, method: RegExp, data: RegExp): boolean {
  const named = valueOf(args, method);
  return named === undefined ? args.some((word) => data.test(word)) : !onlyReads.test(named);
}

// Whether a word is an address on this computer. `localhost@example.com` is not.
function isHere(word: string): boolean {
  const place = word.replace(/^\w+:\/\//, "").split(/[/?#]/)[0] ?? "";
  const host = place.slice(place.lastIndexOf("@") + 1).replace(/:\d*$/, "");
  return /^(([\w-]+\.)*localhost|127(\.\d+){1,3}|0\.0\.0\.0|\[::1\])$/i.test(host);
}
const namesNoAddress = /^(-[sSfLkvig#]*[dFHxoT]|--(data|form|post|body|header|proxy|json)[\w-]*)$/;
function goesFar(all: Words): boolean {
  const args = all.filter((_, index) => !namesNoAddress.test(all[index - 1] ?? ""));
  return !args.some(isHere) || args.some((word) => /^\w+:\/\//.test(word) && !isHere(word));
}

const curlMethod = /^(-[sSfLkvig#]*X|--request(?==|$))/;
const curlData = /^(-[sSfLkvig#]*[dFT]|--(data|form|json|upload-file)\b)/;
const wgetMethod = /^--method(?==|$)/;
const wgetData = /^--(post|body)-(data|file)\b/;
const githubMethod = /^(-X|--method(?==|$))/;
const githubData = /^(-[fF]|--(field|raw-field|input)\b)/;

function gitHub(args: Words): boolean {
  const plain = withoutFlags(args, "-R", "--repo").join(" ");
  // A question in GraphQL carries data too. Only a mutation changes something.
  if (/^api graphql\b/.test(plain)) return /\bmutation\b/.test(plain);
  if (/^api\b/.test(plain)) return sends(args, githubMethod, githubData);
  return /^(release (create|delete|edit|upload)|repo (delete|archive)|pr (create|merge|close)|workflow run)/.test(
    plain,
  );
}

function git(args: Words): boolean {
  const [command] = withoutFlags(args, "-C", "-c", "--git-dir", "--work-tree", "--namespace");
  if (command === "push") return !has(args, "-n");
  if (command === "reset") return has(args, "--hard");
  if (command === "clean") return !args.some((word) => /^-[a-z]*n/.test(word));
  return command === "branch" && has(args, "-D");
}

function supabase(args: Words): boolean {
  const plain = withoutFlags(args).join(" ");
  if (/^db (push|reset)\b/.test(plain)) {
    return !has(args, "--local") && (plain.startsWith("db push") || has(args, "--linked"));
  }
  return /^(functions|projects|branches|secrets) (deploy|delete|set|unset)\b/.test(plain);
}

/** For each program: whether it does something risky with these arguments. The answer is final. */
export const programs: Readonly<Record<string, (args: Words) => boolean>> = {
  git,
  gh: gitHub,
  docker: containers,
  podman: containers,
  kubectl: infrastructure,
  helm: infrastructure,
  terraform: infrastructure,
  tofu: infrastructure,
  pulumi: infrastructure,
  aws: cloud,
  gcloud: cloud,
  az: cloud,
  gsutil: cloud,
  rclone: cloud,
  supabase,
  rsync: copyFar,
  scp: copyFar,
  twine: (args) => has(args, "upload"),
  gem: (args) => has(args, "push", "yank"),
  goreleaser: (args) => has(args, "release"),
  vercel: (args) =>
    withoutFlags(args).length === 0 ||
    has(args, "--prod", "deploy", "remove", "rm", "promote", "rollback", "alias", "redeploy"),
  dotnet: (args) => has(args, "push", "delete"),
  eas: (args) => has(args, "submit", "update"),
  heroku: (args) => args.some((word) => /:(release|destroy|reset)$/.test(word)),
  prisma: (args) => has(args, "reset", "deploy"),
  "redis-cli": (args) => args.some((word) => /^flush(all|db)$/i.test(word)),
  curl: (args) => goesFar(args) && !has(args, "-G", "--get") && sends(args, curlMethod, curlData),
  wget: (args) => goesFar(args) && sends(args, wgetMethod, wgetData),
};
