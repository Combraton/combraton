// Templates that a team shares: plain files in the project, which come and go with git. Whoever can
// change the project can change them, so nothing in them is trusted.
import { checkWorkflow, readWorkflowText, type Template, Workflow } from "@combraton/drawing";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as SecureRandom from "effect/crypto/SecureRandom";

import { broken, notFound, wrongInput } from "./errors.ts";

/** Where the shared templates of a project are. */
const PLACE = ".combraton/workflows";
const LARGEST_FILE = 200_000;
const MOST_FILES = 200;
// People read these files, and git compares them line by line.
const asText = Schema.encodeEffect(Schema.fromJsonString(Workflow, { space: 2 }));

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

const isInside = (path: Path.Path, inner: string, outer: string) =>
  inner.startsWith(outer.endsWith(path.sep) ? outer : `${outer}${path.sep}`);

const readOne = Effect.fnUntraced(function* (folder: string, name: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const file = `${PLACE}/${name}`;
  const cannot = (text: string): Read => ({ broken: { file, text } });
  const real = yield* fs.realPath(path.join(folder, name));
  if (!isInside(path, real, folder)) {
    return cannot("This is a link to a place outside of the folder, so it is not read.");
  }
  const { type, size } = yield* fs.stat(real);
  if (type !== "File") return cannot("This is not a file.");
  if (size > LARGEST_FILE) return cannot("This file is larger than 200 kB, so it is not read.");
  const read = readWorkflowText(yield* fs.readFileString(real));
  if (!read.found) return cannot(read.problem.text);
  const { workflow, problems, canRun } = checkWorkflow(read.input, "person");
  const wrong = problems.find(({ level }) => level === "mustFix");
  if (workflow === null || !canRun) return cannot(wrong?.text ?? "This is not a drawing.");
  const template: Template = { templateId: file, from: "project", workflow };
  return { template };
});

/** Reads the shared templates as they are now. One that is broken does not hide the others. */
export const readSharedTemplates = Effect.fn("readSharedTemplates")(
  function* (projectFolder: string) {
    const fs = yield* FileSystem.FileSystem;
    const folder = yield* realPlace(projectFolder);
    const names = folder === null ? [] : yield* fs.readDirectory(folder);
    const files = names.filter((name) => name.endsWith(".json")).toSorted();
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
      broken: read.flatMap((one) => ("broken" in one ? [one.broken] : [])),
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
    if (!(yield* fs.exists(place))) yield* fs.makeDirectory(place).pipe(Effect.catch(cannotWrite));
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
 * Writes one file into the project and says where in `templateId`. It never commits. With `replaces`,
 * that file gets the new content. Otherwise no file that is there is touched.
 */
export const writeSharedTemplate = Effect.fn("writeSharedTemplate")(
  function* (projectFolder: string, workflow: Workflow, replaces: string | null) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const folder = yield* makePlace(projectFolder);
    const names = new Set(yield* fs.readDirectory(folder));
    let name = replaces === null ? `${fileNameOf(workflow)}.json` : path.basename(replaces);
    if (replaces !== null && !names.has(name)) return yield* notFound("template");
    for (let number = 2; replaces === null && names.has(name); number += 1) {
      name = `${fileNameOf(workflow)}-${number}.json`;
    }
    // Written beside it and then renamed: no reader sees half a file, and a link is not followed.
    const id = yield* (yield* SecureRandom.SecureRandom).uuidV4();
    const half = path.join(folder, `.${id}.tmp`);
    const text = yield* asText(workflow);
    yield* fs.writeFileString(half, `${text}\n`, { flag: "wx" }).pipe(
      Effect.andThen(fs.rename(half, path.join(folder, name))),
      Effect.onError(() => Effect.ignore(fs.remove(half, { force: true }))),
    );
    const template: Template = { templateId: `${PLACE}/${name}`, from: "project", workflow };
    return template;
  },
  Effect.catchTags({ PlatformError: cannotWrite, SchemaError: cannotWrite }),
);
