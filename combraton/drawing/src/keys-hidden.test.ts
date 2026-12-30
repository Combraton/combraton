import { describe, expect, it } from "@effect/vitest";

import { keyShapesHidden, keysHidden } from "./secrets.ts";

// Put together here, so that no file of ours holds anything that looks like a real key.
const address = (...parts: string[]) => parts.join("@");
const value = "Zq7Vn2Kd";
const long = `${value}abcdefghijklmnopqrstuvwx`;
const mail = address("support", "shop.example");
const at = "https://shop.example";

// A goal is what other agents work from, so all of this must reach them.
const stays: readonly string[] = [
  `Put ${mail} into the footer, as mailto:${mail}`,
  `Written by Jane Doe <${mail}>`,
  "It breaks at /orders?status=open&page=2",
  `Open ${at}/orders?status=open&page=2#top, then page 3`,
  `Search with ${at}/search?keyword=red+shoes&sort=price`,
  `The link ${at}/unsubscribe?mail=${mail}&step=2 is dead`,
  `git clone ssh://${address("git", "github.example")}/me/shop.git`,
  `git clone ${address("git", "github.example")}:me/shop.git`,
  `http://localhost:3000/${address("", "jane")}/posts is empty`,
  "The file is in /Users/jane/shop",
  "Add basic authentication, not bearer authentication.",
  "Fix the cookies: the banner covers the footer",
  "password: must have 8 letters",
  "Password: at least 8 letters",
  "Keys:\n- Enter saves\n- Escape closes",
  "interface User { password: string; token: number }",
  "<li key={item.id}>",
  "OPENAI_API_KEY is not set",
];

// The text, and what is left of it.
const goes: readonly (readonly [string, string, string])[] = [
  ["a token in a query", `/a?page=2&token=${value}&sort=up`, "/a?page=2&token=[hidden]&sort=up"],
  ["a key in a query", `${at}/a?api_key=${value}&page=2`, `${at}/a?api_key=[hidden]&page=2`],
  ["a signature in a query", `/f?se=2026&sig=${value}`, "/f?se=2026&sig=[hidden]"],
  ["a long signature", `/f?X-Amz-Signature=${value}&a=1`, "/f?X-Amz-Signature=[hidden]&a=1"],
  ["a password of a form", `/in?user[password]=${value}&a=1`, "/in?user[password]=[hidden]&a=1"],
  ["what looks like a key in a query", `/a?q=${long}&page=2`, "/a?q=[hidden]&page=2"],
  [
    "a password in an address",
    `postgres://shop:${address(value, "db.example")}/shop?mail=${mail}`,
    `postgres://shop:${address("[hidden]", "db.example")}/shop?mail=${mail}`,
  ],
  [
    "a password with signs of an address",
    `postgres://shop:${address("pa/ss", value, "localhost")}/shop`,
    `postgres://shop:${address("[hidden]", "localhost")}/shop`,
  ],
  [
    "the password of a user called token",
    `https://x-access-token:${address(value, "github.example")}/a.git`,
    `https://x-access-token:${address("[hidden]", "github.example")}/a.git`,
  ],
  ["a header", `Authorization: Bearer ${long}`, "Authorization: Bearer [hidden]"],
  ["a short header", `Authorization: token ${value}`, "Authorization: token [hidden]"],
  ["a header without its name", `send bearer ${long}`, "send bearer [hidden]"],
  ["a user for curl", `curl -u shop:${value} ${at}`, `curl -u [hidden] ${at}`],
  [
    "a hook",
    `https://hooks.slack.com/services/T1/${value}`,
    "https://hooks.slack.com/services/[hidden]",
  ],
  ["a named value", `PASSWORD=${value}&more`, "PASSWORD=[hidden]"],
  ["a commented value", `#DB_PASSWORD=${value}&more`, "#DB_PASSWORD=[hidden]"],
  ["values below a name", `tokens:\n  - ${value}\n  - x`, "tokens:\n  [hidden]\n  [hidden]"],
  ["a block of words", "password: |\n  correct horse", "password: [hidden]\n  [hidden]"],
  ["a cookie", `Cookie: session=${value}; b=1`, "Cookie: [hidden]"],
  ["an API key", `Use ${["sk", "ant", long].join("-")} here`, "Use [hidden] here"],
  ["a long run", `It is ${long}.`, "It is [hidden]."],
];

describe("what is hidden in a question, which the person has to understand", () => {
  it.each(["Which token: short or long lived?", "Password: ask again", "API_KEY=none"])(
    "is not what stands behind a word: %s",
    (text) => {
      expect(keyShapesHidden(text)).toBe(text);
    },
  );

  it.each([
    [`Use ${["sk", "ant", long].join("-")}?`, "Use [hidden]?"],
    [`Token: ${long}`, "Token: [hidden]"],
    [
      `Is postgres://shop:${address(value, "db.example")}/shop right?`,
      `Is postgres://shop:${address("[hidden]", "db.example")}/shop right?`,
    ],
  ])("is what looks like a key itself: %s", (text, left) => {
    expect(keyShapesHidden(text)).toBe(left);
  });
});

describe("what is hidden in a goal", () => {
  it.each(stays)("is not this: %s", (text) => {
    expect(keysHidden(text)).toBe(text);
  });

  it.each(goes)("is %s", (_what, text, left) => {
    expect(keysHidden(text)).toBe(left);
  });

  it.each(["?", "&", "?a", "&a=", "://", "://a:", "a:b@", "://a:b@", "?key="])(
    "takes no longer than the text is long, also for %j",
    (piece) => {
      const made = piece.repeat(Math.ceil(200_000 / piece.length));
      for (const text of [made, `https://${made}`]) expect(keysHidden(text)).not.toBe("");
    },
  );
});
