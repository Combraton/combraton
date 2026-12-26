// oxlint-disable effecttsgo/node-builtin-import -- looks for links before any Effect runtime starts
import * as NodeFS from "node:fs";

import { isInT3DataFolder, t3DataFolderRefusal } from "@combraton-base/shared/t3DataFolder";
import * as Option from "effect/Option";

export type JoinPath = (first: string, ...segments: string[]) => string;

function normalizeConfiguredBaseDir(combratonHome: Option.Option<string>): Option.Option<string> {
  if (Option.isNone(combratonHome)) {
    return Option.none();
  }
  const trimmed = combratonHome.value.trim();
  return trimmed.length > 0 ? Option.some(trimmed) : Option.none();
}

export function resolveDesktopBaseDir(input: {
  readonly homeDirectory: string;
  readonly joinPath: JoinPath;
  readonly combratonHome: Option.Option<string>;
}): string {
  return Option.getOrElse(normalizeConfiguredBaseDir(input.combratonHome), () =>
    input.joinPath(input.homeDirectory, ".combraton"),
  );
}

// As many names down as the deepest file this app uses, like userdata/logs/server-child.log.
const LINK_DEPTH = 3;

const readFolder = (folder: string) => {
  try {
    return NodeFS.readdirSync(folder, { withFileTypes: true });
  } catch {
    return [];
  }
};

/** Also true for a link that leads to a folder. */
const isFolder = (path: string) => {
  try {
    return NodeFS.statSync(path).isDirectory();
  } catch {
    return false;
  }
};

/** The first link under `folder`, up to `depth` names down, that leads into upstream's folder. */
function findLinkOut(
  folder: string,
  depth: number,
  input: { readonly homeDirectory: string; readonly joinPath: JoinPath },
): string | undefined {
  for (const entry of readFolder(folder)) {
    const path = input.joinPath(folder, entry.name);
    if (entry.isSymbolicLink() && isInT3DataFolder(path, input.homeDirectory)) return path;
    const below = depth > 1 && isFolder(path) ? findLinkOut(path, depth - 1, input) : undefined;
    if (below !== undefined) return below;
  }
  return undefined;
}

/**
 * Why the data folder asked for must not be used: it, or a link in it, reaches upstream's folder.
 * Nothing when none does. This app writes there before the server starts, so it asks for itself.
 */
export function dataFolderRefusal(input: {
  readonly homeDirectory: string;
  readonly joinPath: JoinPath;
  readonly combratonHome: Option.Option<string>;
}): string | undefined {
  const baseDir = resolveDesktopBaseDir(input);
  if (isInT3DataFolder(baseDir, input.homeDirectory)) {
    return t3DataFolderRefusal(baseDir, "COMBRATON_HOME");
  }
  const link = findLinkOut(baseDir, LINK_DEPTH, input);
  return link === undefined ? undefined : t3DataFolderRefusal(link);
}

export function resolveDesktopStateDir(input: {
  readonly baseDir: string;
  readonly isDevelopment: boolean;
  readonly joinPath: JoinPath;
  readonly combratonHome: Option.Option<string>;
}): string {
  const useDevSubdir =
    input.isDevelopment && Option.isNone(normalizeConfiguredBaseDir(input.combratonHome));
  return input.joinPath(input.baseDir, useDevSubdir ? "dev" : "userdata");
}
