// Fails when the built app holds an address of the T3 team: their hosts, and their pages on
// other sites. Run it after `pnpm exec vp run --filter t3 build`.
import { BUILT_APP, type BuiltFile, readBuiltFiles } from "./built-files.ts";

// Their hosts with any subdomain and path, then their GitHub pages and store listings.
const T3_ADDRESS = new RegExp(
  [
    /(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[\w-]+\.)*(?:t3\.codes|t3\.chat|pinglabs\.[\w-]+(?:\.[\w-]+)*)(?![\w-])(?:\/[\w./?=&%#-]*[\w/=&%#-])?/,
    /(?:github(?:usercontent)?\.com\/)?pingdotgg\/t3code(?:\/[\w./?=&%#-]*[\w/=&%#-])?/,
    /github\.com\/apps\/t3-code(?:[\w./-]*[\w/-])?/,
    /(?:apps\.apple\.com|play\.google\.com)\/[\w./?=-]*(?:t3-code|t3tools)(?:[\w./?=-]*[\w/=-])?/,
  ]
    .map((pattern) => pattern.source)
    .join("|"),
  "gi",
);

// An address stays only when nothing in the app opens or calls it. Each one needs its reason.
const ALLOWED = new Map([
  // T3 Code writes thread links with this. The app reads them and writes its own address.
  ["https://app.t3.codes", "read in pasted thread links"],
  // The name of the t3.json format, which project files already carry. Nothing fetches it.
  ["https://t3.codes/schema/t3.json", "the name of a file format"],
  // A product name in translated sentences of the T3 Connect screens, which never open.
  ["t3.chat", "a name in sentences"],
]);

/** Every T3 address in `files` that is not on the short list. Empty means the build is clean. */
export function findHostProblems(files: ReadonlyArray<BuiltFile>): string[] {
  if (files.length === 0) {
    return ["There is nothing to check. Build first: pnpm exec vp run --filter t3 build"];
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
