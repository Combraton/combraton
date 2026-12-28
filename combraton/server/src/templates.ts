import {
  type AgentId,
  builtInTemplates,
  checkWorkflow,
  type Template,
  templatePrompt,
  withoutChatCard,
  Workflow,
} from "@combraton/drawing";
import type { CallInput } from "@combraton/drawing/views";
import { oneByOne, type StepHandle, StepRunner } from "@combraton/runner";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Exit from "effect/Exit";
import * as Schema from "effect/Schema";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as SqlClient from "effect/sql/SqlClient";

import { askToDraw } from "./ask-to-draw.ts";
import { wordsForAgent } from "./draw.ts";
import { makeCopy, putBack, removeCopy } from "./drawing-copy.ts";
import { broken, notFound, notNow, wrongInput } from "./errors.ts";
import { modelProblems } from "./models.ts";
import { folderToRunIn, projectFolderOf } from "./project-setup.ts";
import type { DrawingCopy } from "./records.ts";
import {
  isShared,
  readSharedTemplates,
  sharedTemplateOf,
  writeSharedTemplate,
} from "./shared-templates.ts";

const cannotRead = broken("Combraton could not read your templates.");
const cannotSave = broken("Combraton could not save this template.");

const Row = Schema.Struct({
  template_id: Schema.String,
  workflow_json: Schema.fromJsonString(Workflow),
});
const readRow = Schema.decodeUnknownEffect(Row);
const asJson = Schema.encodeEffect(Schema.fromJsonString(Workflow));

/** The person's own templates, which they have in every project. The newest is last. */
const ownTemplates = Effect.fnUntraced(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql`
    SELECT template_id, workflow_json FROM templates ORDER BY saved_at, rowid
  `.pipe(Effect.catch(cannotRead));
  const read = yield* Effect.forEach(rows, (row) =>
    readRow(row).pipe(
      Effect.map(({ template_id: templateId, workflow_json: workflow }): readonly Template[] => [
        { templateId, from: "yours", workflow },
      ]),
      Effect.catch((cause) =>
        Effect.logError("A saved template cannot be read", { cause }).pipe(Effect.as([])),
      ),
    ),
  );
  return read.flat();
});

// An older version, or somebody who wrote a shared file, can have left the card of a chat in it.
const withoutCard = (template: Template): Template => ({
  ...template,
  workflow: withoutChatCard(template.workflow),
});

/**
 * The templates that a project can start from: ours, the person's own, and those in the project's
 * files as they are now. `broken` are shared files that cannot be used, each with the reason.
 */
export const listTemplates = Effect.fn("listTemplates")(function* (input: {
  readonly projectId: string;
}) {
  const shared = yield* readSharedTemplates(yield* projectFolderOf(input.projectId));
  return {
    templates: [
      ...builtInTemplates,
      ...[...(yield* ownTemplates()), ...shared.templates].map(withoutCard),
    ],
    broken: shared.broken,
  };
});

/** One template of a project. It fails when it is gone or broken by now. */
export const templateOf = Effect.fnUntraced(function* (projectId: string, templateId: string) {
  const folder = yield* projectFolderOf(projectId);
  if (isShared(templateId)) {
    return withoutCard(yield* sharedTemplateOf(folder, templateId));
  }
  const templates = [...builtInTemplates, ...(yield* ownTemplates())];
  const template = templates.find((one) => one.templateId === templateId);
  return withoutCard(template ?? (yield* notFound("template")));
});

const saveOwn = Effect.fnUntraced(function* (workflow: Workflow, replaces: string | null) {
  const sql = yield* SqlClient.SqlClient;
  const templateId = replaces ?? (yield* (yield* SecureRandom.SecureRandom).uuidV4());
  const row = {
    template_id: templateId,
    workflow_json: yield* asJson(workflow),
    saved_at: DateTime.formatIso(yield* DateTime.now),
  };
  yield* sql`
    INSERT INTO templates ${sql.insert(row)}
    ON CONFLICT (template_id) DO UPDATE SET workflow_json = excluded.workflow_json
  `;
  const template: Template = { templateId, from: "yours", workflow };
  return template;
}, Effect.catch(cannotSave));

const removeOwn = Effect.fnUntraced(function* (templateId: string) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`DELETE FROM templates WHERE template_id = ${templateId}`.pipe(
    Effect.catch(cannotSave),
  );
});

const locks = oneByOne();

/** One change of a template after the other. Many disks take "A.json" and "a.json" for one file. */
const inTurn = (folder: string, templateId: string) =>
  locks(isShared(templateId) ? `${folder} ${templateId}`.toLowerCase() : templateId);

// An older app takes a file with a field that it does not know for broken.
const withoutEfforts = (workflow: Workflow): Workflow => ({
  ...workflow,
  steps: workflow.steps.map((step) => {
    if (!("agent" in step)) return step;
    const { effort: _ours, ...rest } = step;
    return rest;
  }),
});

/** Writes a drawing that was checked, but not over one that the person has not seen. */
const put = Effect.fnUntraced(function* (
  { projectId, share, replaces, seen }: CallInput<"saveTemplate">,
  folder: string,
  workflow: Workflow,
) {
  const old = replaces === null ? null : yield* templateOf(projectId, replaces);
  if (old?.from === "builtIn") {
    return yield* wrongInput(
      "This template comes with Combraton and stays as it is.",
      "Save yours as a new one.",
    );
  }
  // Somebody can have changed it in another window, or a shared file in the project.
  if (old && seen && !Equal.equals(old.workflow, seen)) {
    return yield* notNow(
      "This template was changed in the meantime.",
      "Look at it again, or save yours over it.",
    );
  }
  if (share) {
    const inPlace = old?.from === "project" ? old.templateId : null;
    const template = yield* writeSharedTemplate(folder, withoutEfforts(workflow), inPlace);
    // From now on it is shared. A second one, only for the person, would soon be different.
    if (old?.from === "yours") yield* removeOwn(old.templateId);
    return template;
  }
  // A shared file belongs to everybody in the project, so it stays when one person saves their own.
  return yield* saveOwn(workflow, old?.from === "yours" ? old.templateId : null);
});

/**
 * Saves a drawing for reuse, for the person or as a file of the project, when the checker finds
 * nothing that must be fixed. Otherwise nothing is saved, and the answer says what is wrong.
 */
export const saveTemplate = Effect.fn("saveTemplate")(function* (input: CallInput<"saveTemplate">) {
  const folder = yield* projectFolderOf(input.projectId);
  const { workflow: drawn, problems, canRun } = checkWorkflow(input.workflow, "person");
  if (drawn === null || !canRun) return { template: null, problems };
  const wrong = yield* modelProblems(drawn.steps);
  if (wrong.length > 0) return { template: null, problems: wrong };
  const write = put(input, folder, withoutChatCard(drawn));
  const template = yield* input.replaces === null ? write : inTurn(folder, input.replaces)(write);
  return { template, problems };
});

/** Removes one of the person's own templates. Work that was started from it keeps its drawing. */
export const removeTemplate = Effect.fn("removeTemplate")(function* (
  input: CallInput<"removeTemplate">,
) {
  const { projectId, templateId } = input;
  const { from } = yield* templateOf(projectId, templateId);
  if (from === "builtIn") {
    return yield* wrongInput(
      "This template comes with Combraton and cannot be removed.",
      "Pick one of your own.",
    );
  }
  if (from === "project") {
    return yield* wrongInput(
      `This template belongs to the project. It is the file ${templateId}.`,
      "Delete the file in the project if nobody needs it any more.",
    );
  }
  // A save that is under way must not bring it back.
  yield* locks(templateId)(removeOwn(templateId));
  return {};
});

/**
 * Lets an agent write a template from the person's words, and gives it with what the checker says.
 * Nothing is saved. When the page goes away meanwhile, the agent is stopped.
 */
export const describeTemplate = Effect.fn("describeTemplate")(function* (input: {
  readonly projectId: string;
  readonly words: string;
  readonly agent: AgentId;
  /** `null` is the person's usual one. */
  readonly model: string | null;
}) {
  const { projectId, agent, model } = input;
  const runner = yield* StepRunner;
  const words = yield* wordsForAgent(input.words);
  if (words === "") {
    return yield* wrongInput("Nothing is described yet.", "Say what the template is for.");
  }
  const project = yield* folderToRunIn(projectId, "describe the template again");
  const drawingId = yield* (yield* SecureRandom.SecureRandom).uuidV4();
  const title = "Drawing: a template";
  const prompt = templatePrompt(words);
  let atWork: StepHandle | null = null;
  const drawIn = (copy: DrawingCopy) =>
    askToDraw(
      { drawingId, projectId, copy, agent, model, title, prompt, doneStep: null },
      {
        started: (handle) =>
          Effect.sync(() => {
            atWork = handle;
          }),
        checking: Effect.void,
        sentBack: () => Effect.void,
      },
    );
  // Nobody has to wait until the agent has really stopped and the copy is gone.
  const cleanUp = Effect.fnUntraced(
    function* (made: DrawingCopy, exit: Exit.Exit<unknown, unknown>) {
      const copy = { ...made, chatId: atWork?.chatId ?? null };
      if (atWork !== null && Exit.isFailure(exit)) {
        yield* Effect.ignore(runner.stopStep(atWork));
        yield* putBack(copy);
      }
      yield* removeCopy(copy);
    },
    (cleaning) => Effect.forkDetach(cleaning),
  );
  return yield* Effect.acquireUseRelease(makeCopy(drawingId, project), drawIn, cleanUp);
});
