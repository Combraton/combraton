import type {
  ModelSelection,
  ProjectId,
  ProviderOptionDescriptor,
  ServerProvider,
  ServerProviderModel,
  ServerSettings,
} from "@combraton-base/contracts";

import type { LegacyProjectSettingsFields } from "./projectSettings.ts";
import { usualModel } from "./usualModel.ts";

type Select = Extract<ProviderOptionDescriptor, { type: "select" }>;

// The name of the option at Claude and MiniMax, and at Codex. Gemini marks its own as "reasoning".
const names = new Set(["effort", "reasoningEffort"]);
// The first is a word in the message, the second a switch of its own, and the third is no level.
const noLevels = new Set(["ultrathink", "ultracode", "default"]);

const optionOf = (model: Pick<ServerProviderModel, "capabilities"> | undefined) =>
  model?.capabilities?.optionDescriptors?.find(
    (option): option is Select =>
      option.type === "select" && (option.role === "reasoning" || names.has(option.id)),
  );

const levelsOf = (option: Select) => option.options.filter(({ id }) => !noLevels.has(id));

/** How hard a model can think, the least first, as its provider says it. Missing when nobody knows. */
export function effortsOf(
  model: Pick<ServerProviderModel, "capabilities">,
): readonly { readonly effort: string; readonly name: string }[] | undefined {
  const option = optionOf(model);
  const levels = option === undefined ? [] : levelsOf(option);
  return levels.length === 0
    ? undefined
    : levels.map(({ id, label }) => ({ effort: id, name: label }));
}

const optionIds = new Map<string, string>([
  ["claudeAgent", "effort"],
  ["codex", "reasoningEffort"],
]);

// Where the levels are not known, the name of the option is that of the program that runs the agent.
const optionIdOf = (provider: ServerProvider, option: Select | undefined): string | undefined =>
  option?.id ?? optionIds.get(provider.driver);

/** The effort that a choice of a model names, if it does. */
export function effortIn(provider: ServerProvider, { model, options = [] }: ModelSelection) {
  const id = optionIdOf(provider, optionOf(provider.models.find(({ slug }) => slug === model)));
  const value = options.find((one) => one.id === id)?.value;
  return typeof value === "string" ? value : undefined;
}

// A level that the model does not offer is left out: Codex would take it, and the step would fail.
function withEffort(
  provider: ServerProvider,
  choice: ModelSelection,
  effort: string | undefined,
): ModelSelection {
  if (effort === undefined) return choice;
  const option = optionOf(provider.models.find(({ slug }) => slug === choice.model));
  const id = optionIdOf(provider, option);
  const isOffered = option === undefined || levelsOf(option).some((level) => level.id === effort);
  if (id === undefined || !isOffered) return choice;
  const others = (choice.options ?? []).filter((one) => one.id !== id);
  return { ...choice, options: [...others, { id, value: effort }] };
}

/**
 * What a step of a drawing works with. Its own effort counts first, then the person's, when their
 * default is this very model, and else the model takes its usual one. The server starts the step with
 * it and the page names it, so both ask here.
 */
export function modelOfStep(
  provider: ServerProvider,
  settings: ServerSettings,
  projectId: ProjectId,
  project: LegacyProjectSettingsFields | null,
  { model, effort }: { readonly model?: string | undefined; readonly effort?: string | undefined },
): ModelSelection | null {
  const usual = usualModel(provider, settings, projectId, project);
  if (model === undefined) return usual && withEffort(provider, usual, effort);
  const theirs = usual?.model === model ? effortIn(provider, usual) : undefined;
  return withEffort(provider, { instanceId: provider.instanceId, model }, effort ?? theirs);
}

/** How hard a model thinks when nobody says it, as its provider tells, or `null`. */
export function usualEffortOf(provider: ServerProvider, model: string): string | null {
  const option = optionOf(provider.models.find(({ slug }) => slug === model));
  return option?.currentValue ?? option?.options.find(({ isDefault }) => isDefault)?.id ?? null;
}
