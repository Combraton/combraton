import {
  ANTIGRAVITY_DEFAULT_MODEL,
  type ModelSelection,
  type ProjectId,
  type ProviderOptionDescriptor,
  type ServerProvider,
  type ServerProviderModel,
  type ServerSettings,
} from "@combraton-base/contracts";

import type { LegacyProjectSettingsFields } from "./projectSettings.ts";
import { getProviderOptionDescriptors, withLegacyUltracodeEffort } from "./model.ts";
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
function effortIn(provider: ServerProvider, { model, options = [] }: ModelSelection) {
  const listed = provider.models.find(({ slug }) => slug === model);
  const id = optionIdOf(provider, optionOf(listed));
  // Ultracode was a level once, and an app from then saved it as one. It means Extra High.
  const now = withLegacyUltracodeEffort(listed?.capabilities?.optionDescriptors, options);
  const value = now.find((one) => one.id === id)?.value;
  return typeof value === "string" ? value : undefined;
}

// The levels of Claude Code. The app sends no other word to it.
const ofClaude = new Set(["low", "medium", "high", "xhigh", "max"]);

/** Whether the agent gets this level. One that is known not to be offered is never sent. */
function isSent(provider: ServerProvider, model: string, effort: string): boolean {
  const listed = provider.models.find(({ slug }) => slug === model);
  const option = optionOf(listed);
  if (option !== undefined) return levelsOf(option).some(({ id }) => id === effort);
  if (provider.driver !== "claudeAgent") return optionIds.has(provider.driver);
  // Our own list says of each Claude model what it can do. Only other models are not known.
  return (listed === undefined || listed.isCustom) && ofClaude.has(effort);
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
  if (id === undefined || !isSent(provider, choice.model, effort)) return choice;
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

// At Claude it is a switch that not every model has, at Codex one of the speeds that it lists.
function isFast({ models }: ServerProvider, { model, options = [] }: ModelSelection): boolean {
  const known = models.find(({ slug }) => slug === model)?.capabilities?.optionDescriptors ?? [];
  return options.some(({ id, value }) => {
    if (id === "serviceTier") return value === "fast" || value === "priority";
    return id === "fastMode" && value === true && known.some((option) => option.id === id);
  });
}

// The switch of Claude Code with which one agent starts many others. Not every model has it.
const isUltracode = ({ models }: ServerProvider, { model, options }: ModelSelection): boolean => {
  const caps = models.find(({ slug }) => slug === model)?.capabilities;
  return (
    caps != null &&
    getProviderOptionDescriptors({ caps, selections: options }).some(
      ({ id, currentValue }) => id === "ultracode" && currentValue === true,
    )
  );
};

/**
 * The effort that goes to the agent with a choice, if any does. Claude Code always gets one of a model
 * whose levels the app knows: the marked one, when nobody chose one that the model has. Codex and
 * Gemini get none then, so nobody can say which one they take.
 */
function sentEffort(provider: ServerProvider, choice: ModelSelection): string | undefined {
  const effort = effortIn(provider, choice);
  if (effort !== undefined && isSent(provider, choice.model, effort)) return effort;
  const listed = provider.models.find(({ slug }) => slug === choice.model);
  if (provider.driver !== "claudeAgent" || listed === undefined || listed.isCustom)
    return undefined;
  return usualEffortOf(provider, choice.model) ?? undefined;
}

/**
 * What an agent really gets of a choice: the model, and the effort, "fast" and Ultracode only when sent.
 * The page names nothing else. No model is named while Antigravity chooses it itself.
 */
export function worksWithOf(
  provider: ServerProvider,
  choice: ModelSelection,
): {
  readonly model?: string;
  readonly effort?: string;
  readonly fast?: true;
  readonly ultracode?: true;
} {
  const { model } = choice;
  const effort = sentEffort(provider, choice);
  return {
    ...(model === ANTIGRAVITY_DEFAULT_MODEL ? {} : { model }),
    ...(effort === undefined ? {} : { effort }),
    ...(isFast(provider, choice) ? { fast: true } : {}),
    ...(isUltracode(provider, choice) ? { ultracode: true } : {}),
  };
}

/**
 * How hard a model thinks when nobody says it, or `null` when nobody knows. It is the level that is
 * marked in the list of its provider. For Claude the app sends it, and Gemini tells the one it has set.
 */
export function usualEffortOf(provider: ServerProvider, model: string): string | null {
  const option = optionOf(provider.models.find(({ slug }) => slug === model));
  if (option === undefined) return null;
  const usual = option.currentValue ?? option.options.find(({ isDefault }) => isDefault)?.id;
  return levelsOf(option).find(({ id }) => id === usual)?.id ?? null;
}
