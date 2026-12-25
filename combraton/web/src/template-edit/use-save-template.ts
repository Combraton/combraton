import type { Template } from "@combraton/drawing";
import type { CallError } from "@combraton/drawing/views";
import { useState } from "react";

import { type Calls, useCalls } from "../calls.ts";
import { asCallError } from "../problems.ts";
import { noteSaved } from "../templates/saved-note.ts";
import type { TemplateStore } from "./template-store.ts";

/** What the page says of a saved template when it is back at the list. */
const savedWords = (saved: Template | null, name: string) =>
  saved?.from === "builtIn"
    ? `Saved as your own copy, “${name}”. The built-in one is unchanged.`
    : `Saved “${name}”.`;

/** What the buttons of the page need of saving. */
export interface Saving {
  readonly busy: boolean;
  /** Why the last try saved nothing, where the strip does not say it. */
  readonly problem: CallError | null;
  readonly save: () => void;
  readonly cancel: () => void;
}

type Asked = Pick<Calls, "saveTemplate" | "listTemplates"> & {
  readonly projectId: string;
  readonly store: TemplateStore;
};

// What is there now, after the server found another one than this window opened, or none.
async function meets({ listTemplates, projectId, store }: Asked, { templateId }: Template) {
  const { templates } = await listTemplates({ projectId });
  store.compare(templates.find((one) => one.templateId === templateId) ?? null);
  return store.read().elsewhere !== null;
}

// Gives the sentence about the saved one, or `null` where the strip now says why nothing is saved.
async function send(asked: Asked): Promise<string | null> {
  const { saveTemplate, projectId, store } = asked;
  const { mine, saved, share } = store.read();
  const { workflow } = mine;
  const over = saved?.from === "builtIn" ? null : saved;
  try {
    const { template, problems } = await saveTemplate({
      projectId,
      workflow,
      share,
      replaces: over?.templateId ?? null,
      ...(over ? { seen: over.workflow } : {}),
    });
    if (template) return savedWords(saved, template.workflow.name);
    store.find({ workflow, problems });
    return null;
  } catch (error) {
    const { reason } = asCallError(error);
    const mayBeOther = over !== null && (reason === "notNow" || reason === "notFound");
    if (mayBeOther && (await meets(asked, over).catch(() => false))) return null;
    throw error;
  }
}

/** Saves a template that is being changed. It never goes over what somebody else did unasked. */
export function useSaveTemplate(
  projectId: string,
  store: TemplateStore,
  onSaved: () => void,
): Omit<Saving, "cancel"> {
  const { saveTemplate, listTemplates } = useCalls();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<CallError | null>(null);
  const save = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const words = await send({ saveTemplate, listTemplates, projectId, store });
      if (words !== null) {
        noteSaved(projectId, words);
        onSaved();
      }
    } catch (error) {
      setProblem(asCallError(error));
    }
    setBusy(false);
  };
  return { save: () => void save(), busy, problem };
}
