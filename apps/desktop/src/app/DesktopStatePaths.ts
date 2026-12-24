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
