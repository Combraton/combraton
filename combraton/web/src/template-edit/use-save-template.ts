import type { Template } from "@combraton/drawing";
import { CallError } from "@combraton/drawing/views";
import { useEffect, useRef, useState } from "react";

import { type Calls, useCalls } from "../calls.ts";
import { asCallError, outcomeUnknown } from "../problems.ts";
import { noteSaved } from "../templates/saved-note.ts";
import { makesNew, type TemplateStore } from "./template-store.ts";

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

const maybeSaved = () =>
  new CallError({
    reason: "failed",
    message: "The connection was lost.",
    nextAction: "It may be saved already. Press “Save template” again to make sure.",
  });

// Looks at what the server has now. Gives the template when that is what this window sent.
async function look({ listTemplates, projectId, store }: Asked) {
  const list = await listTemplates({ projectId });
  const mine = store.sentIn(list);
  if (!mine) store.compare(list);
  return mine ?? null;
}

// What the server has before something new is made there. Without it nobody could find that again.
const before = ({ listTemplates, projectId, store }: Asked) => {
  const now = store.read();
  return makesNew(now, now.share)
    ? listTemplates({ projectId })
    : Promise.resolve({ templates: [] });
};

// Gives the saved template, or `null` where the page now says why nothing is saved.
async function send(asked: Asked): Promise<Template | null> {
  const { saveTemplate, projectId, store } = asked;
  store.send(await before(asked));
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
    if (template) return template;
    store.find({ workflow, problems });
  } catch (error) {
    const { reason, message } = asCallError(error);
    const isLost = message === outcomeUnknown().message;
    const mayBeOther = over !== null && (reason === "notNow" || reason === "notFound");
    const there = isLost || mayBeOther ? await look(asked).catch(() => null) : null;
    if (there) return there;
    const isSaid = store.read().elsewhere !== null;
    if (isLost && !isSaid) throw maybeSaved();
    store.notSaved();
    if (!isSaid) throw error;
  }
  store.notSaved();
  return null;
}

// Saves what is there, and gives the sentence about it. `null` when something is left to do.
async function saveAll(asked: Asked): Promise<string | null> {
  const { store } = asked;
  const { saved, sent } = store.read();
  const words = ({ workflow }: Template) => savedWords(saved, workflow.name);
  // The last try had no answer. It may be there already, and then only what came later is new.
  const last = sent === null ? null : await look(asked);
  if (last && store.savedAs(last)) return words(last);
  const template = await send(asked);
  return template && store.savedAs(template) ? words(template) : null;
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
  // Whoever has left the page meanwhile is not fetched back.
  const isHere = useRef(false);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);
  const save = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const words = await saveAll({ saveTemplate, listTemplates, projectId, store });
      if (words !== null && isHere.current) {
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
