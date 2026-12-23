// oxlint-disable effecttsgo/node-builtin-import -- One test reads a T3 file as the build does.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { assert, describe, it } from "vite-plus/test";

import { combratonNamePlugin, renameCatalog, renameProduct } from "./name.ts";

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
    assert.equal(renameProduct('"T3 system footprint"'), '"Combraton system footprint"');
    for (const rest of ["process", "operations", "project file", "stops", "could", "requests"]) {
      assert.equal(renameProduct(`"T3 ${rest}"`), `"Combraton ${rest}"`);
    }
  });

  it("renames the name in a link and the badge that is the short name alone", () => {
    assert.equal(renameProduct('"?connectorName=T3%20Code&"'), '"?connectorName=Combraton&"');
    assert.equal(renameProduct('{ children: "T3" }'), '{ children: "Combraton" }');
  });

  it("keeps the names of T3's other products", () => {
    const text =
      "T3 Connect, T3 Chat, T3 Tools, T3 Connect servers, your T3 account and the T3 team";
    assert.equal(renameProduct(text), text);
  });

  it("keeps identifiers, addresses and file formats", () => {
    const text =
      'import "@combraton-base/shared"; "t3-code" "t3.json" T3CODE_HOME T3Wordmark ' +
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

  it("names our branch prefix in the example of the settings, in every language", () => {
    const file = "../../apps/web/src/i18n/translations";
    const folder = NodePath.join(import.meta.dirname, file);
    for (const language of NodeFS.readdirSync(folder)) {
      const texts = NodeFS.readFileSync(NodePath.join(folder, language), "utf8");
      const example = /^.*t3\/add-search.*$/m.exec(texts)?.[0] ?? "";
      // "t3 or t3/ produces t3/add-search", however the language orders its words around it.
      assert.equal(renameProduct(example).match(/combraton/g)?.length, 3, language);
      assert.notMatch(renameProduct(example), /t3[ /]/, language);
    }
    const source = "gt`For example, t3 or t3/ produces t3/add-search.`";
    assert.equal(
      renameProduct(source),
      "gt`For example, combraton or combraton/ produces combraton/add-search.`",
    );
  });

  it("keeps the bare word where it is not our command", () => {
    const text = 'join(versionDir, "t3") owner: "t3" succeed("t3") "t3.cmd" ["t3.cmd", "t3.exe"]';
    assert.equal(renameProduct(text), text);
  });
});

describe("T3 Code's hidden instruction block", () => {
  it("is still recognised after the rename, in T3's spelling and in ours", () => {
    const file = "../../packages/provider-core/src/server/orchestrationInstructions.ts";
    const source = NodeFS.readFileSync(NodePath.join(import.meta.dirname, file), "utf8");
    const built = /const T3_RUNTIME_INSTRUCTIONS =\s*\/(.+)\/;/.exec(renameProduct(source));
    assert.isNotNull(built);
    const marker = new RegExp(built[1]!);
    for (const name of ["T3 Code", "Combraton"]) {
      const block = `<runtime_info>In case you're asked: you are running in ${name}`;
      assert.match(block, marker);
    }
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

describe("renameCatalog", () => {
  const english = {
    a: "T3 threads",
    b: "Feedback for the T3 team",
    c: ["T3 tools and ", { v: "count" }],
    d: "Upgrade on T3 Tools",
  };

  it("renames T3 wherever a language puts it", () => {
    const german = { a: "T3-Threads", c: ["T3-Tools und ", { v: "count" }] };
    assert.deepEqual(renameCatalog(german, english), {
      a: "Combraton-Threads",
      c: ["Combraton-Tools und ", { v: "count" }],
    });
    for (const [theirs, ours] of [
      ["fils T3", "fils Combraton"],
      ["T3 スレッド", "Combraton スレッド"],
      ["hilos de T3.", "hilos de Combraton."],
      ["T3线程", "Combraton线程"],
    ]) {
      assert.deepEqual(renameCatalog({ a: theirs }, english), { a: ours });
    }
  });

  it("keeps T3's other products, also with a hyphen, and the full name for its own rule", () => {
    const kept = "T3 Connect, T3-Connect, T3 Chat, T3-Chat-Konto, T3 Code, T3-Code, T3%20Code";
    assert.deepEqual(renameCatalog({ a: kept }, english), { a: kept });
  });

  it("keeps a text whose English means T3 itself or its product T3 Tools", () => {
    const korean = { b: "T3 팀에 보내는 피드백", d: "T3 Tools 업그레이드" };
    assert.deepEqual(renameCatalog(korean, english), korean);
  });
});

describe("combratonNamePlugin and a translation file", () => {
  const folder = NodePath.join(import.meta.dirname, "../../apps/web/src/i18n/translations");

  it("gives the bundler the file with our name in it", () => {
    const loaded = combratonNamePlugin().load.handler(NodePath.join(folder, "de.json"));
    const rest = /T3(?![ -](?:Code|Connect|Chat|Team))/g;
    assert.deepEqual(loaded?.match(rest), null);
    assert.include(loaded, "T3-Team");
  });

  it("leaves every other file to the bundler", () => {
    const load = combratonNamePlugin().load.handler;
    assert.equal(load(NodePath.join(folder, "../index.ts")), undefined);
    assert.equal(load("/repo/node_modules/left/translations/de.json"), undefined);
  });
});
