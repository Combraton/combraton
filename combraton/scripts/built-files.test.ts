import { assert, describe, it } from "vite-plus/test";

import { readArchiveFiles } from "./built-files.ts";

/** An archive as Electron writes it: four numbers, the list padded to four bytes, then the files. */
function archive(list: string, contents: string): Buffer {
  const json = Buffer.from(list);
  const padded = Buffer.alloc(Math.ceil(json.length / 4) * 4);
  json.copy(padded);
  const numbers = Buffer.alloc(16);
  numbers.writeUInt32LE(4, 0);
  numbers.writeUInt32LE(padded.length + 8, 4);
  numbers.writeUInt32LE(padded.length + 4, 8);
  numbers.writeUInt32LE(json.length, 12);
  return Buffer.concat([numbers, padded, Buffer.from(contents)]);
}

describe("readArchiveFiles", () => {
  it("reads the packed files that can hold words, with where each is", () => {
    const list = `{"files":{
      "apps":{"files":{"main.js":{"size":5,"offset":"0"},"main.js.map":{"size":3,"offset":"5"}}},
      "name.txt":{"size":4,"offset":"8"},
      "beside.js":{"size":4,"unpacked":true},
      "link":{"link":"name.txt"}}}`;

    assert.deepStrictEqual(readArchiveFiles(archive(list, "firstmapname"), "app.asar"), [
      { path: "app.asar/apps/main.js", text: "first" },
      { path: "app.asar/name.txt", text: "name" },
    ]);
  });
});
