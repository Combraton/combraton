// A file that a normal chat names, in projects at the top of a real repository and below it. The app
// counts such names from the top, and a wrong one could open another file with the right name.
// oxlint-disable effecttsgo/node-builtin-import -- the tests make folders and links themselves
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { expect, it } from "@effect/vitest";
import type { CallError } from "@combraton/drawing/views";
import { onWindows } from "@combraton/runner/testing";
import * as Effect from "effect/Effect";

import { git, write } from "./folderTestkit.ts";
import { layerGit, makeHome } from "./projectFoldersTestkit.ts";

const slow = { timeout: 60_000 };
const outside = "This file is outside of your project folder, so it does not open from here.";

/** Opens a file as a chat of the project in `below` does. Gives its way from the top, or the refusal. */
const chatIn = ({ shown, server }: Effect.Success<typeof makeHome>, top: string, below: string) => {
  const projectId = NodePath.join(top, below);
  const where = { kind: "project", projectId } as const;
  return (path: string) =>
    server.openInProgram({ where, path, editor: "vscode", line: null }).pipe(
      Effect.map(() => {
        const { place, folder } = shown.pop() ?? {};
        expect(folder).toBe(projectId);
        return NodePath.relative(top, place ?? "").replaceAll("\\", "/");
      }),
      Effect.catch(({ message }: CallError) => {
        // Whatever is refused has not reached a program.
        expect(shown).toEqual([]);
        return Effect.succeed(message);
      }),
    );
};

it.live(
  "a file of a chat opens where the app counts its name from, and only inside of the project",
  () =>
    Effect.gen(function* () {
      const home = yield* makeHome;
      const { shop: top } = home;
      const names = [
        "same.py",
        "shop/same.py",
        "shop/shop/same.py",
        "shop/web/same.py",
        "other.py",
      ];
      for (const name of names) write(top, name, name);
      const open = {
        atTop: chatIn(home, top, "."),
        oneDeep: chatIn(home, top, "shop"),
        twoDeep: chatIn(home, top, "shop/web"),
      };
      for (const name of names) expect(yield* open.atTop(name)).toBe(name);
      for (const name of names) {
        const inShop = name.startsWith("shop/");
        expect(yield* open.oneDeep(name), name).toBe(inShop ? name : outside);
        const inWeb = name.startsWith("shop/web/");
        expect(yield* open.twoDeep(name), name).toBe(inWeb ? name : outside);
      }
      expect(yield* open.oneDeep("shop/../same.py")).toBe(outside);
      expect(yield* open.oneDeep("shop/gone.py")).toBe("This file is no longer here.");
    }).pipe(Effect.scoped, Effect.provide(layerGit)),
  slow,
);

it.live(
  "a file of a chat does not open when nobody knows from where its name counts",
  () =>
    Effect.gen(function* () {
      const home = yield* makeHome;
      const plain = home.folder("plain");
      write(plain, "same.py", "no repository");
      const open = chatIn(home, plain, ".");
      expect(yield* open("same.py")).toBe("Nobody knows where this file is now.");
      yield* git(plain, "init", "--quiet");
      expect(yield* open("same.py")).toBe("same.py");
    }).pipe(Effect.scoped, Effect.provide(layerGit)),
  slow,
);

it.live.skipIf(onWindows)(
  "a file of a chat opens also when the project was opened through a link",
  () =>
    Effect.gen(function* () {
      const home = yield* makeHome;
      const { shop: top } = home;
      write(top, "shop/same.py", "one");
      const link = NodePath.join(home.home, "linked");
      NodeFS.symlinkSync(NodePath.join(top, "shop"), link);
      const where = { kind: "project", projectId: link } as const;
      const ask = { where, path: "shop/same.py", editor: "vscode", line: null };
      yield* home.server.openInProgram(ask);
      expect(home.shown.pop()?.place).toBe(NodePath.join(link, "same.py"));
    }).pipe(Effect.scoped, Effect.provide(layerGit)),
  slow,
);
