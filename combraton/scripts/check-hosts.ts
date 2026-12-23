// Fails when the built app holds an address of the T3 team: their hosts, their pages on other
// sites, and the key that names their sign-in server. `check-name.ts` reads our source. This reads the
// result, which also holds other people's packages. Run it after
// `pnpm exec vp run --filter combraton build`.
import { BUILT_APP, type BuiltFile, readBuiltFiles } from "./built-files.ts";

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

if (import.meta.main) {
  const problems = findHostProblems(await readBuiltFiles(BUILT_APP));
  for (const problem of problems) process.stderr.write(`${problem}\n`);
  process.stderr.write(`check-hosts: ${problems.length} problem(s)\n`);
  process.exitCode = problems.length === 0 ? 0 : 1;
}
