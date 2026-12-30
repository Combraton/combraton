// One file, or the names in one folder, of the copy of the project that the agent in the chat about a
// workflow has. Anybody can have written what is in there, and it can have led the agent astray: so the
// path it gives can be any at all, and what it reads is marked as the words of others.
import { CallError } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import { notNow, wrongInput } from "./errors.ts";
import { cannotLook, placeInside } from "./inside-folder.ts";
import { isShownAsItIs, theirName, theirs } from "./others-words.ts";
import { readProjectBytes } from "./project-file.ts";
import type { WorkRecord } from "./records.ts";
import { copyMade } from "./workflow-texts.ts";

/** Nobody reads more of them, and each one is looked at. */
const MOST_NAMES = 2000;

const sayIt = "Go on without it, and say so when it matters for your answer.";

const noCopy = () =>
  notNow(
    "Your copy of the project is not there now.",
    "Go on without the files, and say so. Combraton makes a copy when the person asks the next question.",
  );
const noSuchFile = () =>
  new CallError({
    reason: "notFound",
    message: "There is no such file or folder in your copy of the project.",
    nextAction:
      'Write each name as the list of its folder has it. Where the list says that a name cannot be written here, no name opens it: tell the person so. Without "file" you get the list of the top folder.',
  });

/** What the guard says to a person who picked from a list, in words for this agent. */
const forAgent = (error: CallError) => {
  if (error.reason === "notFound") return noSuchFile();
  if (error.reason !== "wrongInput") return notNow(error.message, sayIt);
  return wrongInput(
    "This is no place in your copy of the project.",
    'Give a path inside of it, such as "src/index.ts". Nothing else can be read here.',
  );
};

/** The copy of a work. Its time goes before its files do, so without a time it is as good as gone. */
const copyOf = Effect.fnUntraced(function* (workflowChat: WorkRecord["workflowChat"]) {
  const { folder, copied } = workflowChat ?? {};
  if (folder === undefined || copied === undefined) return yield* noCopy();
  const isThere = yield* (yield* FileSystem.FileSystem).exists(folder);
  return isThere ? { folder, copied } : yield* noCopy();
});

/**
 * The names on the real way from the copy to what was asked for. A disk can take many spellings for one
 * name, such as ".GIT" or "git~1" for ".git". So each name must also be the one that its folder lists.
 */
const wayTo = Effect.fnUntraced(function* (folder: string, name: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const place = yield* placeInside(folder, { from: folder, name }).pipe(Effect.mapError(forAgent));
  const way = path.relative(folder, place).split(path.sep).filter(Boolean);
  if (way.some(isGit)) return yield* wrongInput("Nothing of .git can be read here.", sayIt);
  let above = folder;
  for (const one of way) {
    const listed = yield* fs.readDirectory(above);
    if (!listed.some((other) => other.normalize() === one.normalize())) return yield* noSuchFile();
    above = path.join(above, one);
  }
  return { place, way: way.join("/") };
});

const isGit = (name: string) => name.toLowerCase() === ".git";

/** What is at a name of a list. A link is not followed: what is behind it can lie outside. */
const kindOf = Effect.fnUntraced(function* (place: string, name: string) {
  const fs = yield* FileSystem.FileSystem;
  const own = (yield* Path.Path).join(place, name);
  const isLink = yield* fs.readLink(own).pipe(
    Effect.as(true),
    Effect.orElseSucceed(() => false),
  );
  if (isLink) return "link";
  // One odd name, such as one that is no text on Linux, must not take the whole list away.
  return yield* fs.stat(own).pipe(
    Effect.map(({ type }) => type),
    Effect.orElseSucceed(() => "notSeen" as const),
  );
});

/** A name as the list shows it, with what the agent has to know before it asks for it. */
const listedName = Effect.fnUntraced(function* (place: string, name: string) {
  const kind = yield* kindOf(place, name);
  const remarks = [
    ...(kind === "link" ? ["a link"] : []),
    ...(kind === "notSeen" ? ["cannot be looked at"] : []),
    ...(isOrdinary(kind) ? [] : ["neither a file nor a folder"]),
    // A line break is shown as "?" and a key as "[hidden]", and nothing has that name.
    ...(isShownAsItIs(name) ? [] : ["its name cannot be written here"]),
  ];
  const shown = theirName(kind === "Directory" ? `${name}/` : name);
  return `  ${shown}${remarks.length === 0 ? "" : ` (${remarks.join(", ")})`}`;
});

const isOrdinary = (kind: string) => ["File", "Directory", "link", "notSeen"].includes(kind);

const folderText = Effect.fnUntraced(function* (place: string, way: string) {
  const folder = way === "" ? "The top folder" : `The folder ${theirName(way)}`;
  const all = yield* (yield* FileSystem.FileSystem).readDirectory(place);
  const names = all.filter((name) => !isGit(name)).toSorted();
  if (names.length === 0) return { title: `${folder}:`, text: "It is empty." };
  const shown = yield* Effect.forEach(names.slice(0, MOST_NAMES), (name) =>
    listedName(place, name),
  );
  const more = names.length - shown.length;
  const missing = more > 0 ? ` ${more} more names are not in this list.` : "";
  const title = `${folder}. A name with "/" at its end is a folder.${missing}`;
  return { title, text: shown.join("\n") };
});

/** The text, or `null` when it is none. Two bytes for each letter would show as a text full of NUL. */
const decoded = (bytes: Uint8Array) =>
  Effect.try({
    try: () => new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    catch: () => null,
  }).pipe(
    Effect.map((text) => (text.includes("\0") ? null : text)),
    Effect.orElseSucceed(() => null),
  );

const fileText = Effect.fnUntraced(function* (folder: string, way: string) {
  const read = yield* readProjectBytes(folder, way);
  if ("why" in read) {
    return yield* read.why === "tooLarge"
      ? notNow("This file is larger than 200 kB.", `It is not read. ${sayIt}`)
      : noSuchFile();
  }
  const text = yield* decoded(read.bytes);
  if (text === null) return yield* notNow("This file is no text in UTF-8.", sayIt);
  return {
    title: `The file ${theirName(way)}:`,
    text: text === "" ? "It is empty." : theirs(text),
  };
});

/**
 * What is at a path in the copy that a chat has. Without a path it is the top folder. The `head` belongs
 * before every part: what this is, and how old.
 */
export const copiedText = Effect.fn("copiedText")(
  function* (workflowChat: WorkRecord["workflowChat"], name = ".") {
    const { folder, copied } = yield* copyOf(workflowChat);
    const { place, way } = yield* wayTo(folder, name);
    const { type } = yield* (yield* FileSystem.FileSystem).stat(place);
    const { title, text } = yield* type === "Directory"
      ? folderText(place, way)
      : fileText(folder, way);
    return { head: `${copyMade(copied)}\n\n${title}`, text };
  },
  // The disk went away, or the copy did in this very moment.
  Effect.catchTags({ PlatformError: () => Effect.fail(forAgent(cannotLook())) }),
);
