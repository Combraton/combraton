// Templates that a team shares: plain files in the project, which come and go with git. Whoever can
// change the project can change them, so nothing in them is trusted.
import { checkWorkflow, type Template, Workflow } from "@combraton/drawing";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as SecureRandom from "effect/crypto/SecureRandom";

import { broken, notFound, wrongInput } from "./errors.ts";
import { isInside, readProjectFile } from "./project-file.ts";

/** Where the shared templates of a project are. */
const PLACE = ".combraton/workflows";
const MOST_FILES = 200;
// People read these files, and git compares them line by line.
const asText = Schema.encodeEffect(Schema.fromJsonString(Workflow, { space: 2 }));

const readJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));
const notRead = {
  outside: "This is a link to a place outside of the folder, so it is not read.",
  notAFile: "This is not a file.",
  tooLarge: "This file is larger than 200 kB, so it is not read.",
} as const;

/** Whether this id is the one of a shared template: its place in the project. */
export const isShared = (templateId: string) => templateId.startsWith(`${PLACE}/`);

/** A shared file that cannot be used, and why, in one sentence. */
export interface BrokenTemplate {
  /** Its place in the project. */
  readonly file: string;
  readonly text: string;
}

type Read = { readonly template: Template } | { readonly broken: BrokenTemplate };

/**
 * The real folder of the shared templates, or `null` when there is none. A link that leads out of
 * the project counts as none.
 */
const realPlace = Effect.fnUntraced(function* (projectFolder: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const place = path.join(projectFolder, PLACE);
  if (!(yield* fs.exists(place))) return null;
  const real = yield* fs.realPath(place);
  return isInside(path, real, yield* fs.realPath(projectFolder)) ? real : null;
});

const readOne = Effect.fnUntraced(function* (folder: string, name: string) {
  const file = `${PLACE}/${name}`;
  const cannot = (text: string): Read => ({ broken: { file, text } });
  const read = yield* readProjectFile(folder, name);
  if ("why" in read) return cannot(notRead[read.why]);
  const json = yield* Effect.option(readJson(read.text));
  if (json._tag === "None") return cannot("This file is not written as correct JSON.");
  const { workflow, problems, canRun } = checkWorkflow(json.value, "person");
  const wrong = problems.find(({ level }) => level === "mustFix");
  if (workflow === null || !canRun) return cannot(wrong?.text ?? "This is not a drawing.");
  const template: Template = { templateId: file, from: "project", workflow };
  return { template };
});

const isTemplateFile = (name: string) => name.toLowerCase().endsWith(".json");

/** One shared template, without a look at the others. It fails when it is gone or broken by now. */
export const sharedTemplateOf = Effect.fn("sharedTemplateOf")(function* (
  projectFolder: string,
  templateId: string,
) {
  const path = yield* Path.Path;
  const name = templateId.slice(PLACE.length + 1);
  // The id comes from a page. It names a file in this folder and in no other one.
  if (path.basename(name) !== name || !isTemplateFile(name)) return yield* notFound("template");
  const read = yield* realPlace(projectFolder).pipe(
    Effect.flatMap((folder) => (folder === null ? Effect.succeed(null) : readOne(folder, name))),
    Effect.catch((cause) =>
      Effect.logWarning("A shared template cannot be read", { name, cause }).pipe(Effect.as(null)),
    ),
  );
  return read !== null && "template" in read ? read.template : yield* notFound("template");
});

/** Says what is left out, so that nobody looks for a template that is there. */
const leftOut = (names: readonly string[]): readonly BrokenTemplate[] => {
  const [first, ...others] = names;
  if (first === undefined) return [];
  const which = others.length === 0 ? "This one is" : `This one and ${others.length} more are`;
  const text = `Only the first ${MOST_FILES} files here are read. ${which} left out.`;
  return [{ file: `${PLACE}/${first}`, text }];
};

/** Reads the shared templates as they are now. One that is broken does not hide the others. */
export const readSharedTemplates = Effect.fn("readSharedTemplates")(
  function* (projectFolder: string) {
    const fs = yield* FileSystem.FileSystem;
    const folder = yield* realPlace(projectFolder);
    const names = folder === null ? [] : yield* fs.readDirectory(folder);
    const files = names.filter(isTemplateFile).toSorted();
    const read = yield* Effect.forEach(files.slice(0, MOST_FILES), (name) =>
      readOne(folder ?? "", name).pipe(
        Effect.catch((cause) =>
          Effect.logWarning("A shared template cannot be read", { name, cause }).pipe(
            Effect.as<Read>({
              broken: { file: `${PLACE}/${name}`, text: "This file cannot be read." },
            }),
          ),
        ),
      ),
    );
    return {
      templates: read.flatMap((one) => ("template" in one ? [one.template] : [])),
      broken: [
        ...read.flatMap((one) => ("broken" in one ? [one.broken] : [])),
        ...leftOut(files.slice(MOST_FILES)),
      ],
    };
  },
  Effect.catch(broken("The shared templates of this project could not be read.")),
);

const cannotWrite = broken("The template could not be written into the project.");

const fileNameOf = ({ name }: Workflow) =>
  name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 60)
    .replace(/^-+|-+$/g, "") || "workflow";

const makePlace = Effect.fnUntraced(function* (projectFolder: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  // Step by step, so that nothing is made behind a link that leads out of the project.
  for (const folder of [path.dirname(PLACE), PLACE]) {
    const place = path.join(projectFolder, folder);
    // Somebody else can make it in the same moment, and that is fine.
    if (!(yield* fs.exists(place))) yield* fs.makeDirectory(place, { recursive: true });
    const real = yield* fs.realPath(place);
    if (isInside(path, real, yield* fs.realPath(projectFolder))) continue;
    return yield* wrongInput(
      `The folder ${folder} of this project is a link to another place, so nothing is written there.`,
      "Make it a normal folder, or save the template only for yourself.",
    );
  }
  return path.join(projectFolder, PLACE);
});

/**
 * Gives the finished file a name that nobody has, and says which. A link never takes the place of a
 * file, also not of one that came in this moment. Many disks take "A.json" and "a.json" for one.
 */
const putAsNew = Effect.fnUntraced(function* (half: string, folder: string, start: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const taken = new Set((yield* fs.readDirectory(folder)).map((name) => name.toLowerCase()));
  for (let number = 1; ; number += 1) {
    const name = number === 1 ? `${start}.json` : `${start}-${number}.json`;
    if (taken.has(name)) continue;
    const isMine = yield* fs.link(half, path.join(folder, name)).pipe(
      Effect.as(true),
      Effect.catchIf(
        ({ reason }) => reason._tag === "AlreadyExists",
        () => Effect.succeed(false),
      ),
    );
    if (isMine) return name;
  }
});

/**
 * Writes one file into the project and says where in `templateId`. It never commits. With `replaces`,
 * that file gets the new content. Otherwise no file that is there is touched.
 */
export const writeSharedTemplate = Effect.fn("writeSharedTemplate")(
  function* (projectFolder: string, workflow: Workflow, replaces: string | null) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const folder = yield* makePlace(projectFolder);
    const old = replaces === null ? null : path.basename(replaces);
    if (old !== null && !(yield* fs.readDirectory(folder)).includes(old)) {
      return yield* notFound("template");
    }
    // Written beside it first: no reader sees half a file, and a link is not followed.
    const id = yield* (yield* SecureRandom.SecureRandom).uuidV4();
    const half = path.join(folder, `.${id}.tmp`);
    const text = yield* asText(workflow);
    const name = yield* fs
      .writeFileString(half, `${text}\n`, { flag: "wx" })
      .pipe(
        Effect.andThen(
          old === null
            ? putAsNew(half, folder, fileNameOf(workflow))
            : Effect.as(fs.rename(half, path.join(folder, old)), old),
        ),
        Effect.ensuring(Effect.ignore(fs.remove(half, { force: true }))),
      );
    const template: Template = { templateId: `${PLACE}/${name}`, from: "project", workflow };
    return template;
  },
  Effect.catchTags({ PlatformError: cannotWrite, SchemaError: cannotWrite }),
);
