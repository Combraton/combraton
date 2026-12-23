// Fails when the built app holds an address of the T3 team: their hosts, their pages on other
// sites, and the key that names their sign-in server. The one address that stays in every built file
// is also read in our source, so that no new use of it goes unseen. Run it after
// `pnpm exec vp run --filter combraton build`.
// oxlint-disable effecttsgo/node-builtin-import -- A plain script that finds the repository it is in.
import * as NodePath from "node:path";

import { BUILT_APP, type BuiltFile, readBuiltFiles } from "./built-files.ts";
import { listFiles, readText } from "./repository.ts";
import { isCode } from "./source.ts";

// Their hosts with any subdomain and path, their GitHub account and repositories on any host,
// their GitHub app and store listings, then their Clerk key, which holds `clerk.t3.codes` in base64.
const T3_ADDRESS = new RegExp(
  [
    /(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[\w-]+\.)*(?:t3\.codes|t3\.chat|t3code\.com|t3tools\.com|pinglabs\.[\w-]+(?:\.[\w-]+)*)(?![\w-])(?:\/[\w./?=&%#-]*[\w/=&%#-])?/,
    /(?:(?:[\w-]+\.)+[a-z]+\/(?:[\w.-]+\/)*pingdotgg(?![\w-])|pingdotgg(?=\/[\w-]))(?:\/[\w./?=&%#-]*[\w/=&%#-])?/,
    /github\.com\/apps\/t3-code(?:[\w./-]*[\w/-])?/,
    /(?:apps\.apple\.com|play\.google\.com)\/[\w./?=-]*(?:t3-code|t3tools)(?:[\w./?=-]*[\w/=-])?/,
    /(?:pk_(?:live|test)_)?Y2xlcmsudDMuY29kZXM[\w=]*/,
  ]
    .map((pattern) => pattern.source)
    .join("|"),
  "gi",
);

// An address stays only for a reason, written here.
const ALLOWED = new Map([
  // T3 Code writes thread links with this. The app reads them and writes its own address.
  ["https://app.t3.codes", "read in pasted thread links"],
  // The name of the t3.json format, which project files already carry. Nothing fetches it.
  ["https://t3.codes/schema/t3.json", "the name of a file format"],
  // A product name in translated sentences of the T3 Connect screens, which never open.
  ["t3.chat", "a name in sentences"],
  // Their build of the speech libraries, downloaded when a person turns local speech on. We
  // have no build of our own yet.
  ["pingdotgg/audio.cpp", "the speech libraries' name"],
  ["github.com/pingdotgg/audio.cpp/releases/download/", "the speech libraries' download"],
]);

/** Every T3 address in `files` that is not on the short list. Empty means the build is clean. */
export function findHostProblems(files: ReadonlyArray<BuiltFile>): string[] {
  if (files.length === 0) {
    return ["There is nothing to check. Build first: pnpm exec vp run --filter combraton build"];
  }
  return files.flatMap(({ path, text }) => {
    const found = Array.from(text.matchAll(T3_ADDRESS), ([address]) => address);
    return [...new Set(found)]
      .filter((address) => !ALLOWED.has(address))
      .map((address) => `${path}: ${address}`);
  });
}

// The address above, by T3's constant for it or written out, and the files that used it when this
// was written. All of them read pasted links or write none unless a build names a hosted app.
const HOSTED_APP = /DEFAULT_HOSTED_APP_URL|https:\/\/app\.t3\.codes/;
const USES_THE_HOSTED_APP = new Set([
  "apps/server/src/auth/mcpOAuthHttp.ts",
  "apps/server/src/cloud/publicConfig.ts",
  "apps/web/src/hostedPairing.ts",
  "packages/shared/src/connectAuth.ts",
  "packages/shared/src/ownThreadLinks.ts",
  "packages/shared/src/promptLinks.ts",
  "packages/shared/src/providerAuthReturnUrl.ts",
  "packages/shared/src/threadLinks.ts",
]);

/** Every source file of the app that newly uses the address of T3's hosted app. */
export function findNewHostedAppUses(root: string): string[] {
  return listFiles(root, "apps/server/src", "apps/web/src", "packages")
    .filter((path) => isCode(path) && !path.includes(".test.") && !USES_THE_HOSTED_APP.has(path))
    .filter((path) => HOSTED_APP.test(readText(root, path)))
    .map(
      (path) =>
        `${path}: newly uses the address of T3's hosted app. Use our own address, or add the file to the list in check-hosts.ts when nothing leads a person there.`,
    );
}

if (import.meta.main) {
  const problems = [
    ...findHostProblems(await readBuiltFiles(BUILT_APP)),
    ...findNewHostedAppUses(NodePath.resolve(import.meta.dirname, "../..")),
  ];
  for (const problem of problems) process.stderr.write(`${problem}\n`);
  process.stderr.write(`check-hosts: ${problems.length} problem(s)\n`);
  process.exitCode = problems.length === 0 ? 0 : 1;
}
