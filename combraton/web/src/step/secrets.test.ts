import { describe, expect, it } from "@effect/vitest";

import { withoutSecrets } from "./secrets.ts";

// Put together here, so that no file of ours holds anything that looks like a real key or path.
const path = (...parts: string[]) => ["", ...parts].join("/");
const address = (...parts: string[]) => parts.join("@");
const letters = "abcdefghijklmnopqrstuvwx";
const value = "Zq7Vn2Kd";
const long = `${value}${letters}${letters}`;
const lines = (...all: string[]) => all.join("\n");
const gitHash = "3f9a1c0".repeat(5);
const mail = address("jane.doe", "example.invalid");

// Every row is something a review found getting through: the text, and what must not be left.
const goes: readonly (readonly [string, string, readonly string[]])[] = [
  ["an API key", ["key sk", "ant", letters].join("-"), [letters]],
  ["a GitHub token", ["using ghp", letters].join("_"), [letters]],
  ["a bearer header", `Authorization: Bearer ${long}`, [value]],
  ["a named secret", `STRIPE_SECRET_KEY=${value}`, [value]],
  ["a password in a file", `"password": "${value}"`, [value]],
  ["a variable with KEY", `OPENAI_KEY=${value}`, [value]],
  ["another one", `STRIPE_KEY=${value}`, [value]],
  ["and another", `ENCRYPTION_KEY=${value}`, [value]],
  ["a variable with PASS", `DB_PASS=${value}`, [value]],
  ["a variable with AUTH", `NPM_AUTH=${value}`, [value]],
  ["a registry line", `//registry.npmjs.org/:_authToken=${value}`, [value]],
  ["a password of many words", `PASSWORD="correct horse battery"`, ["correct", "horse", "battery"]],
  ["a password in escaped quotes", `{\\"password\\":\\"${value} more\\"}`, [value, "more"]],
  ["a password that holds a quote", `password="${value}\\"more words"`, [value, "more", "words"]],
  ["a password option", `mysql --password ${value} shop`, [value]],
  ["a token option", `deploy --token '${value} two'`, [value, "two"]],
  ["a user for curl", `curl -u deploy:${value} https://example.invalid`, [value]],
  ["a token header", `Authorization: token ${value}`, [value]],
  ["a cookie", `Cookie: session=${value}; other=${value}x`, [value]],
  ["a token in an address", `git clone https://${address(value, "github.com")}/a.git`, [value]],
  ["a key in a query", `GET https://example.invalid/list?key=${value}&page=2`, [value]],
  ["a signature in a query", `/file?X-Amz-Signature=${value}`, [value]],
  ["a bot address", `https://api.telegram.org/bot123456789:${long}/sendMessage`, [value]],
  ["a database password", `postgres://a:${address("pa/ss", value)}@localhost/a`, ["pa/ss", value]],
  ["a Hugging Face key", `hf_${long}`, [value]],
  ["a SendGrid key", `SG.${long}.${long}`, [value]],
  ["a Google sign-in", `ya29.${long}`, [value]],
  ["a Slack app key", `xapp-1-${long}`, [value]],
  ["a webhook secret", `whsec_${long}`, [value]],
  ["an Amazon session key", "ASIA".concat("ABCDEFGHIJKLMNOP"), ["ABCDEFGHIJKLMNOP"]],
  ["a mail address", `written by ${mail}`, ["jane.doe", "example.invalid"]],
  ["a disk's name", `${path("Volumes", "Jane Roe SSD", "shop")} is full`, ["Jane", "Roe"]],
  ["a folder name in one word", "cwd: -Users-jroe-shop", ["jroe"]],
  [
    "a private key",
    lines("-----BEGIN PRIVATE KEY-----", value, "-----END PRIVATE KEY-----"),
    [value],
  ],
  ["the end of a private key", lines(value, "-----END RSA PRIVATE KEY-----", "done"), [value]],
  ["a YAML block", lines("password: |", `  ${value}`, "  second half", "user: a"), [value, "half"]],
  ["a folded YAML block", lines("  token: >-", `    ${value}`, `    ${value}x`), [value]],
  ["a value below its name", lines("api_key:", `  ${value}`), [value]],
  ["a value on the next line", lines("api_key:", value), [value]],
  ["a YAML list of secrets", lines("secrets:", `  - ${value}`, `  - ${value}x`), [value]],
  ["a list that is not indented", lines("secrets:", `- ${value}`, `- ${value}x`), [value]],
  ["a named pair", lines("- name: DB_PASSWORD", `  value: ${value}`), [value]],
  ["a named pair with a block", lines("name: API_TOKEN", "value: |", `  ${value}`), [value]],
  ["a JSON value below", lines("{", `  "password":`, `    "${value} more"`, "}"), [value, "more"]],
  ["a JSON value in line", lines(`  "password":`, `  "${value} more",`), [value, "more"]],
  ["an object of secrets", lines(`"credentials": {`, `  "user": "${value}"`, "}"), [value]],
  ["a value after a line end", lines("API_KEY=\\", value), [value]],
  ["an option before a line end", lines("run --password \\", `  ${value} shop`), [value]],
  ["a value cut in two", lines(`API_KEY=${value}\\`, "secondhalf"), [value, "secondhalf"]],
  ["a docker sign-in", `docker login -u me -p ${value}`, [value]],
  ["a database sign-in", `mysql -u root -p${value} shop`, [value]],
  ["a password for ssh", `sshpass -p '${value}' ssh host`, [value]],
  ["a password for redis", `redis-cli -h db -a ${value} ping`, [value]],
  ["a docker sign-in on two lines", lines("docker login -u me \\", `  -p ${value}`), [value]],
  ["a Slack webhook", `https://hooks.slack.com/services/T0001/B0002/${value}`, [value]],
  ["a Discord webhook", `https://discord.com/api/webhooks/1234/${value}-x_${value}`, [value]],
  ["a key in a path", `https://rpc.example.invalid/v3/${"9f8e7d6c".repeat(4)}`, ["9f8e7d6c"]],
  ["a long key in a path", `GET /hooks/${long}/run`, [value]],
  ["a short Pwd", `Server=db;Uid=a;Pwd=${value};`, [value]],
  ["DB_PWD", `DB_PWD=${value}`, [value]],
  ["a password in XML", `<password>${value} more</password>`, [value, "more"]],
  ["a netrc line", `machine api.example.invalid login me password ${value}`, [value]],
  [
    "a netrc file",
    lines("machine api.example.invalid", "  login me", `  password ${value}`),
    [value],
  ],
  ["a key named in an error", `Incorrect API key provided: ${long}.`, [value]],
  ["the surname of an author", `Author: Jane Doe <${mail}>`, ["Jane", "Doe"]],
  [
    "the name of a co-author, anywhere",
    lines(`Co-Authored-By: Jane Doe <${mail}>`, "ask Doe about it"),
    ["Jane", "Doe"],
  ],
  // A password that stands in one word with something else, or with no word at all.
  ["a Postgres password", `PGPASSWORD=${value} psql -h db`, [value]],
  ["a variable with PASSWORD inside", `DBPASSWORD=${value}`, [value]],
  ["a name in small letters", `dbpassword: ${value}`, [value]],
  ["a root password in JSON", `"rootpassword": "${value}"`, [value]],
  ["a Java property", `java -Dpassword=${value} -jar shop.jar`, [value]],
  ["an htpasswd value", `htpasswd=${value}`, [value]],
  // Markdown, which is how agents write.
  ["a bold label", `**Password:** ${value}`, [value]],
  ["a bold label of two words", `**API key:** ${value}`, [value]],
  ["a name in code marks", `\`API_KEY\`: ${value}`, [value]],
  ["a bold name", `**DB_PASSWORD**: ${value}`, [value]],
  ["a table row", `| DB_PASSWORD | ${value} |`, [value]],
  ["a table row with a bold label", `| **API key** | \`${value}\` | prod |`, [value]],
  ["a value in code marks", `password: \`${value} more\``, [value, "more"]],
  // A space instead of a sign.
  ["an AWS setting", `aws configure set aws_secret_access_key ${value}`, [value]],
  ["an npm setting", `npm config set _authToken ${value}`, [value]],
  ["a fish variable", `set -gx API_KEY ${value}`, [value]],
  ["a Docker variable", `ENV API_KEY ${value}`, [value]],
  ["a password in SQL", `ALTER USER a WITH PASSWORD '${value} more';`, [value, "more"]],
  ["a password in small SQL", `create role a password '${value}'`, [value]],
  ["an SQL sign-in", `CREATE USER a IDENTIFIED BY '${value}';`, [value]],
  ["an SQL sign-in with a plugin", `IDENTIFIED WITH mysql_native_password BY '${value}'`, [value]],
  // Output with something in front of a line, or between a name and its value.
  ["a value in colours", `API_KEY\u001b[0m=\u001b[32m${value}\u001b[0m`, [value]],
  ["colours written out", `API_KEY\\u001b[0m=${value}`, [value]],
  ["a diff of a YAML block", lines("+password: |", `+  ${value}`), [value]],
  ["a diff of a value below", lines("-api_key:", `-  ${value}`, "+user: a"), [value]],
  ["a numbered file", lines("3\tpassword: |", `4\t  ${value}`), [value]],
  ["a numbered search hit", lines("3:password:", `4:  ${value}`), [value]],
  ["a string over lines", lines(`password = "${value}`, 'secondhalf"'), [value, "secondhalf"]],
  ["a name in git blame", `${gitHash} (Jane Doe 2026-12-24 10:00:00 +0530 3) x`, ["Jane", "Doe"]],
  ["the name git is told", lines("user.name=Jane Doe", "Doe wrote it"), ["Jane", "Doe"]],
];

// What a report is for. It must stay as it is.
const stays: readonly string[] = [
  "Tokens used: 1200. The password field is empty.",
  "Tests  1 failed, 37 passed (38)",
  "passed: 38",
  "author: x",
  "npm error While resolving: react@19.2.0",
  "git push -u origin main",
  "Is it done? See src/send.ts:88",
  "src/pages/home/components/Hero.tsx imports src/components/List.tsx: components are missing",
  "GET /home/index 404, the index is missing",
  `commit ${gitHash}`,
  "dist/assets/chunkDiwrgTda12345678abcdef.js 3 kB",
  "at handleRequestsForTheShop (src/index.ts:12:4) exit code 1",
  "docker run -p 8080:80 shop",
  "mkdir -p build/out",
  "Commit: 3f9a1c0\nreverts 3f9a1c0",
  "- name: PORT\n  value: 80",
  "Tests: 3 passes, 0 failures",
  "bypass: true",
  "OPENAI_API_KEY is not set.",
  "PRIMARY KEY (work_id, chat_id)",
  `${"0".repeat(8)} (Not Committed Yet 2026-12-24 10:00:00 +0530 3) it does not send yet`,
  "The STRIPE_KEY environment variable is missing",
  "tests/test_auth.py::test_missing_api_key FAILED",
  "| Tokens used | 1200 |",
  lines("password:", "12345678 rows"),
];

describe("what is hidden before anything is shared", () => {
  it.each(goes)("holds no %s", (_what, text, gone) => {
    const clean = withoutSecrets(text);
    for (const piece of gone) expect(clean).not.toContain(piece);
    expect(clean).toMatch(/\[hidden\]|~/);
  });

  it.each(stays)("leaves what is not secret alone: %s", (text) => {
    expect(withoutSecrets(text)).toBe(text);
  });

  // Nobody's name stands before an address that takes no answers, as agents sign their commits.
  it.each(["noreply", "no-reply"])("takes no name from a line with a %s address", (word) => {
    const line = `Co-Authored-By: Claude Opus <${address(word, "example.invalid")}>`;
    expect(withoutSecrets(lines(line, "ask Claude about Opus"))).toContain("ask Claude about Opus");
  });

  it("takes only the value of the pair whose name says it is secret", () => {
    const env = lines("- name: DB_PASSWORD", `  value: ${value}`, "- name: PORT", "  value: 80");
    expect(withoutSecrets(env)).toContain("- name: PORT\n  value: 80");
  });

  it.each([
    ["a home name with a space", path("Users", "Jane Roe", "shop"), "~/shop"],
    ["the same on Windows", "C:\\Users\\Jane Roe\\shop", "~\\shop"],
    ["doubled backslashes", "C:\\\\Users\\\\jroe\\\\shop", "~\\\\shop"],
    ["small letters", "c:\\users\\jroe\\shop", "~\\shop"],
    ["a file address", `file://${path("home", "jroe", "shop")}`, "file://~/shop"],
  ])("says nothing of %s", (_what, text, left) => {
    expect(withoutSecrets(text)).toBe(left);
  });

  it("says nothing of the person in a project folder or a message that holds their name", () => {
    const text = `jroes-shop belongs to JRoe, see ${path("home", "jroe", "jroes-shop")}`;
    expect(withoutSecrets(text).toLowerCase()).not.toContain("jroe");
    expect(withoutSecrets("open jroes-shop", path("Users", "jroe")).toLowerCase()).not.toContain(
      "jroe",
    );
  });

  it.each([
    ["max", "the maximum is 5"],
    ["ann", "the channel is closed"],
  ])("hides the name %s as a whole word only", (name, text) => {
    expect(withoutSecrets(text, path("Users", name))).toBe(text);
    expect(withoutSecrets(`ask ${name}`, path("Users", name))).toBe("ask [hidden]");
  });

  it.each([
    "a",
    "-",
    "key",
    "cookie-",
    "a.b@",
    'token="\\',
    "https://a",
    "/Users/a b ",
    "eyJ-",
    "<a ",
    "(  ",
    "password ",
    "password '",
    "| key ",
    "key** ",
    "+",
    "1:",
    "\u001b[",
    'key="\n',
  ])("takes no longer than the text is long, also for %j", (piece) => {
    // A pattern that begins anew at every letter needs minutes for this much text, far over the
    // project's time limit for one test.
    const made = piece.repeat(Math.ceil(200_000 / piece.length));
    for (const text of [made, `https://${made}`]) {
      expect(withoutSecrets(text, path("Users", "sam")).length).toBeGreaterThan(0);
    }
  });

  // Each needed minutes, or threw, before: far over the project's time limit for one test.
  it.each([
    ["spaces between a name and a word", `a:${" ".repeat(200_000)}x`],
    ["spaces before a line end of Windows", `name: API_KEY\nvalue:${" ".repeat(200_000)}\r`],
    [
      "thirty thousand home folders",
      Array.from({ length: 30_000 }, (_, at) => path("Users", `name${at}`, "x")).join("\n"),
    ],
  ])("takes no longer for %s", (_what, text) => {
    expect(withoutSecrets(text).length).toBeGreaterThan(0);
  });

  it.each([100, 100_000])("leaves out a line that gives a name of %i letters", (length) => {
    const author = `Author: ${"ab".repeat(length / 2)}`;
    expect(withoutSecrets(lines(author, "next"))).toBe("[hidden]\nnext");
  });
});
