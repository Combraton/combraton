import { assert, describe, it } from "vite-plus/test";

import { CREDIT } from "../brand/credit.ts";
import { findNameProblems } from "./check-name.ts";

const about = { path: "client/about.js", text: `const credit = "${CREDIT}";` };

describe("findNameProblems", () => {
  it("accepts a build that says T3 Code only in the credit line", () => {
    const page = { path: "client/index.html", text: "<title>Combraton</title> T3 Connect" };
    assert.deepEqual(findNameProblems([about, page]), []);
  });

  it("names the file and the words around a T3 Code", () => {
    const [problem, ...others] = findNameProblems([
      about,
      { path: "client/index.html", text: "<title>T3 Code</title>" },
    ]);
    assert.include(problem, "client/index.html");
    assert.include(problem, "<title>T3 Code</title>");
    assert.deepEqual(others, []);
  });

  it("finds the name as translations join it, also in the file with the credit", () => {
    const problems = findNameProblems([{ ...about, text: `${about.text} "T3-Code-Version"` }]);
    assert.lengthOf(problems, 1);
  });

  it("fails on T3 Code's data folder where a person or an agent can read it", () => {
    const page = { path: "server.mjs", text: 'const off = "in its home (~/.t3 by default)";' };
    const [problem, ...others] = findNameProblems([about, page]);
    assert.include(problem, "server.mjs");
    assert.include(problem, "~/.t3");
    assert.deepEqual(others, []);
  });

  it("fails on a link that hands the ChatGPT sign-in to their desktop app", () => {
    // What the builder leaves of `${development ? "t3code-dev" : "t3code"}://auth/codex`.
    const card = {
      path: "client/card.js",
      text: "new URL(`${e?`t3code-dev`:`t3code`}://auth/codex`)",
    };
    const [problem, ...others] = findNameProblems([about, card]);
    assert.include(problem, "client/card.js");
    assert.include(problem, "://auth/codex");
    assert.deepEqual(others, []);
  });

  it("fails on anything the rename would still change", () => {
    const page = { path: "server.mjs", text: 'run("Then\\nt3 pair")' };
    const [problem, ...others] = findNameProblems([about, page]);
    assert.include(problem, "server.mjs:1");
    assert.include(problem, "t3 pair");
    assert.deepEqual(others, []);
  });

  it("fails when the credit line is gone", () => {
    const problems = findNameProblems([{ path: "client/index.html", text: "Combraton" }]);
    assert.lengthOf(problems, 1);
    assert.include(problems[0], "credit");
  });

  it("fails when there is nothing to check", () => {
    const [problem] = findNameProblems([]);
    assert.include(problem, "Build first");
  });
});
