import { describe, expect, it } from "vite-plus/test";

import { shortFolder } from "./allProjects";

describe("the folder of a project", () => {
  it.each([
    ["/home/ada/code/shop", "/home/ada", "~/code/shop"],
    ["/home/ada", "/home/ada", "~"],
    ["C:\\Users\\Ada\\shop", "C:\\Users\\Ada", "~\\shop"],
    ["/home/adam/shop", "/home/ada", "/home/adam/shop"],
    ["/srv/shop", "/home/ada", "/srv/shop"],
    ["/srv/shop", undefined, "/srv/shop"],
  ])("%s below %s is written %s", (folder, home, short) => {
    expect(shortFolder(folder, home)).toBe(short);
  });
});
