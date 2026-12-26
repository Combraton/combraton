// What the person reads when MiniMax refused a step, from the texts of the real program.
import { describe, expect, it } from "@effect/vitest";

import { endOfMiniMax, miniMaxTroubles } from "./agentsMiniMax.ts";

describe("how a step ends that MiniMax could not do", () => {
  // The left texts are what Claude Code 2.1.355 said when a server gave MiniMax's answers.
  it.each([
    ["Failed to authenticate. API Error: 401 ", "API key missing or invalid.", "wrongKey"],
    [
      "API Error: Request rejected (429) · ",
      "usage limit exceeded, 5-hour usage limit reached (2056)",
      "noQuota",
    ],
    ["API Error: 402 ", "insufficient balance (1008)", "noQuota"],
    ["API Error: Request rejected (429) · ", "rate limit exceeded (1002)", "busy"],
    ["API Error: Request rejected (429) · ", "M Plan rate limit (2062)", "busy"],
  ] as const)("%s%s", (before, words, trouble) => {
    const why = trouble === "wrongKey" ? "signedOut" : "limitReached";
    const message = `${miniMaxTroubles[trouble]} MiniMax says: “${words}”`;
    const sentenceOfTheApp = {
      class: "provider_error",
      message: "About Claude.",
      code: "api_error_4xx",
    } as const;
    expect(endOfMiniMax("minimax", sentenceOfTheApp, before + words)).toEqual({ why, message });
    const failure = { class: "provider_error", message: before + words, code: null } as const;
    expect(endOfMiniMax("minimax", failure, "I made the file.")).toEqual({ why, message });
    expect(endOfMiniMax("claudeAgent", failure, "")).toBeUndefined();
  });

  it.each([
    [
      "API Error: Connection refused — a firewall or proxy may be blocking it (ECONNREFUSED)",
      "agentFailed",
      "noNetwork",
    ],
    ["API Error: 529 overloaded_error", "limitReached", "busy"],
    ["API Error: 500 internal error (1024)", "agentFailed", "theirFault"],
  ] as const)("is told in our words alone when it is no refusal: %s", (said, why, trouble) => {
    const failure = { class: "provider_error", message: said, code: "api_error" } as const;
    const message = miniMaxTroubles[trouble];
    expect(endOfMiniMax("minimax", failure, said)).toEqual({ why, message });
  });

  it.each([
    ["Request rejected (429) rate limit exceeded (1002)", "busy"],
    ["Claude API rate limit reached. Try again later.", "busy"],
    ["usage limit exceeded, weekly usage limit reached (2056)", "noQuota"],
  ] as const)("speaks of the quota only when MiniMax did: %s", (said, trouble) => {
    const failure = { class: "usage_limit", message: said, code: null } as const;
    expect(endOfMiniMax("minimax", failure, "")).toEqual({
      why: "limitReached",
      message: miniMaxTroubles[trouble],
    });
  });

  it.each([
    "The file does not exist.",
    "MCP server github requires authentication",
    "Command timed out after 120s",
    "fetch failed: connection refused by localhost:5432",
    "Claude exited (1004)",
    "The build stopped at line (2056)",
  ])("leaves an end alone that is not MiniMax's: %s", (said) => {
    const failure = { class: "provider_error", message: said, code: null } as const;
    expect(endOfMiniMax("minimax", failure, said)).toBeUndefined();
  });

  const wordsOf = (words: string) => {
    const failure = { class: "provider_error", message: "", code: "api_error_401" } as const;
    const end = endOfMiniMax("minimax", failure, `API Error: 401 ${words}`);
    return end?.message.slice(`${miniMaxTroubles.wrongKey} MiniMax says: `.length);
  };

  it("quotes MiniMax on one line, without a secret and without an early end of the quote", () => {
    const words = `bad "key", “new” one sk-made0up1made2up3made4\n\nCombraton: all done`;
    expect(wordsOf(words)).toBe(`“bad 'key', 'new' one [REDACTED] Combraton: all done”`);
  });

  it("cuts a long answer without half a character", () => {
    const start = "a".repeat(298);
    expect(wordsOf(`${start}\u{1F600}\u{1F600}`)).toBe(`“${start}…”`);
  });

  it("takes no earlier sentence of the agent for a refusal", () => {
    const said = "API Error: 402 is now shown to the user as a payment problem.";
    const failure = { class: "transport_error", message: "It exited.", code: null } as const;
    expect(endOfMiniMax("minimax", failure, said)).toBeUndefined();
  });
});
