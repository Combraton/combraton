import type { ScopedProjectRef } from "@combraton-base/contracts";
import type { Template } from "@combraton/drawing";
import { create } from "zustand";

/** A template that the person chose in the command window, which is closed by now. */
export const useTemplateInUse = create<{
  readonly chosen: { readonly project: ScopedProjectRef; readonly template: Template } | null;
}>(() => ({ chosen: null }));
