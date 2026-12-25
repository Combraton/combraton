// oxlint-disable effecttsgo/global-date -- Plain screens with no Effect runtime.
// The templates that this window is changing. What is not saved is still there after a reload.
import type { CheckResult, Template, Workflow } from "@combraton/drawing";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { KeptUnsaved } from "../parts/kept-unsaved.ts";
import { KeptTemplate } from "./kept-template.ts";
import { holdsChanges, TemplateStore } from "./template-store.ts";

const read = Schema.decodeOption(Schema.fromJsonString(KeptTemplate));

// How the id of one begins that is not saved anywhere.
const newOnes = "new-";

const stores = new Map<string, TemplateStore>();

// Those among them that would lose something now. They hold back a close.
const unsaved = new KeptUnsaved<TemplateStore>();

const keyOf = (projectId: string, id: string) => `combraton.template ${projectId} ${id}`;

// A browser can forbid its storage. Then a reload loses what is not saved, and the browser asks first.
function remember(key: string, kept: KeptTemplate | null) {
  try {
    if (kept) sessionStorage.setItem(key, JSON.stringify(kept));
    else sessionStorage.removeItem(key);
  } catch {
    // Full or forbidden.
  }
}

function remembered(key: string): KeptTemplate | null {
  try {
    const text = sessionStorage.getItem(key);
    return text === null ? null : Option.getOrNull(read(text));
  } catch {
    return null;
  }
}

function hold(key: string, store: TemplateStore) {
  const { name } = store.read().mine.workflow;
  if (store.isUnsaved()) unsaved.set(key, store, `The template “${name}”`);
  else unsaved.delete(key);
}

function storeWith(key: string, kept: KeptTemplate): TemplateStore {
  const store: TemplateStore = new TemplateStore(kept, (now) => {
    // One that was dropped can still hear from the server, but must not come back.
    if (stores.get(key) !== store) return;
    remember(key, holdsChanges(now) ? now : null);
    hold(key, store);
  });
  stores.set(key, store);
  hold(key, store);
  return store;
}

/** The changes that this window has of a template, or `null` where it has none. */
export function changesOf(projectId: string, id: string): TemplateStore | null {
  const key = keyOf(projectId, id);
  const here = stores.get(key);
  if (here) return here.isUnsaved() ? here : null;
  const kept = remembered(key);
  return kept && storeWith(key, kept);
}

/** Opens a template that is saved. A built-in one stays as it is, so the person gets a copy. */
export function openTemplate(projectId: string, saved: Template): TemplateStore {
  const here = stores.get(keyOf(projectId, saved.templateId));
  if (here && Equal.equals(here.read().saved, saved)) return here;
  const { from, workflow, templateId } = saved;
  const first: Workflow =
    from === "builtIn" ? { ...workflow, name: `${workflow.name} (yours)` } : workflow;
  const found = { workflow: null, problems: [] };
  const share = from === "project";
  const kept = { from, saved, first, mine: first, found, share, sent: null };
  return storeWith(keyOf(projectId, templateId), kept);
}

/** Opens a template that is not saved anywhere, and gives the name that its address has. */
export function openNewTemplate(
  projectId: string,
  { problems }: CheckResult,
  workflow: Workflow,
): string {
  const id = `${newOnes}${Date.now().toString(36)}`;
  const kept: KeptTemplate = {
    from: "new",
    saved: null,
    first: workflow,
    mine: workflow,
    found: { workflow, problems },
    share: false,
    sent: null,
  };
  remember(keyOf(projectId, id), kept);
  storeWith(keyOf(projectId, id), kept);
  return id;
}

/** Whether an address names a template that was not saved when it was opened. */
export const isNewId = (id: string) => id.startsWith(newOnes);

/** Drops the changes, once they are saved or the person leaves without them. */
export function closeTemplate(projectId: string, id: string): void {
  const key = keyOf(projectId, id);
  stores.delete(key);
  unsaved.delete(key);
  remember(key, null);
}
