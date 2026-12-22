import { assert, describe, it } from "vite-plus/test";

import { combratonNamePlugin, renameProduct } from "./name.ts";

describe("renameProduct", () => {
  it("renames the app, also where a translation joins the words", () => {
    assert.equal(renameProduct('"Quit T3 Code"'), '"Quit Combraton"');
    assert.equal(renameProduct('"T3-Code-Version"'), '"Combraton-Version"');
  });

  it("renames the short name where it means this app", () => {
    assert.equal(renameProduct("another T3 server"), "another Combraton server");
    assert.equal(renameProduct("the T3 home"), "the Combraton home");
    assert.equal(renameProduct("T3's browser is missing"), "Combraton's browser is missing");
    assert.equal(renameProduct('"Listed\\nT3 threads"'), '"Listed\\nCombraton threads"');
  });

  it("keeps the names of T3's other products", () => {
    const text = "T3 Connect, T3 Chat, T3 Tools, T3 Connect servers and your T3 account";
    assert.equal(renameProduct(text), text);
  });

  it("keeps identifiers, addresses and file formats", () => {
    const text =
      'import "@t3tools/shared"; "t3-code" "t3.json" T3CODE_HOME T3Wordmark ' +
      '"t3code:theme" "https://t3.codes" "/bin/t3 serve" "tools/t3 pair" x.t3 status';
    assert.equal(renameProduct(text), text);
  });

  it("names our command in the hints people copy", () => {
    assert.equal(renameProduct('"Run `t3 pair` again."'), '"Run `combraton pair` again."');
    assert.equal(
      renameProduct('"first\\nt3 service status"'),
      '"first\\ncombraton service status"',
    );
    assert.equal(renameProduct("`t3 ${subcommand}`"), "`combraton ${subcommand}`");
    assert.equal(renameProduct('"Same as `t3`."'), '"Same as `combraton`."');
    assert.equal(renameProduct('"Install the t3 command?"'), '"Install the combraton command?"');
  });

  it("renames the bare command and its help where they are listed", () => {
    assert.equal(renameProduct('"t3 help"'), '"combraton help"');
    assert.equal(
      renameProduct('[\n\t"t3",\n\t"t3 help",\n]'),
      '[\n\t"combraton",\n\t"combraton help",\n]',
    );
  });

  it("drops npx, which would fetch a package we do not publish", () => {
    assert.equal(renameProduct('"sudo npx t3 browser setup"'), '"sudo combraton browser setup"');
  });

  it("names the root command where the code holds the bare word", () => {
    assert.equal(renameProduct('Command.make("t3", {'), 'Command.make("combraton", {');
    assert.equal(renameProduct('commandPath: ["t3"]'), 'commandPath: ["combraton"]');
    assert.equal(renameProduct('["t3", "update"]'), '["combraton", "update"]');
    assert.equal(renameProduct('resolveCommandPath("t3")'), 'resolveCommandPath("combraton")');
  });

  it("renames the two `--help` lines that call the app by its command", () => {
    assert.equal(
      renameProduct('"Download a newer t3 and switch"'),
      '"Download a newer combraton and switch"',
    );
    assert.equal(
      renameProduct('"Remove t3 from this machine"'),
      '"Remove combraton from this machine"',
    );
  });

  it("keeps the bare word where it is not our command", () => {
    const text = 'join(versionDir, "t3") owner: "t3" succeed("t3") "t3.cmd" ["t3.cmd", "t3.exe"]';
    assert.equal(renameProduct(text), text);
  });
});

describe("combratonNamePlugin", () => {
  const transform = (code: string, id: string) =>
    combratonNamePlugin().transform.handler(code, id)?.code;

  it("rewrites the app's modules and leaves the credit as it is", () => {
    assert.equal(transform('"T3 Code"', "/repo/apps/web/src/branding.ts"), '"Combraton"');
    assert.equal(transform('"T3 Code"', "/repo/combraton/brand/credit.ts"), undefined);
    assert.equal(transform('"T3 Code"', "/repo/node_modules/left/index.js"), undefined);
  });

  it("rewrites the page the app starts from", () => {
    const html = "<title>T3 Code</title>";
    assert.equal(
      combratonNamePlugin().transformIndexHtml.handler(html),
      "<title>Combraton</title>",
    );
  });
});
